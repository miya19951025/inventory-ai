// guard-core: git コマンドのガード判定（純粋関数）。
//
// 契約: evaluateCommand(command, { cwd, branchOf }) → { blocked: false } | { blocked: true, reason: string }
// - 純粋関数。git も実行せず、ファイルにも触れない。ブランチの判定は引数 branchOf(absDir) に委ねる
// - 事前条件: command は string、cwd は絶対パスの string、branchOf は関数（違反したら TypeError）
// - ブロックする:
//   (a) force push（-f / --force / --force-with-lease / -uf などの短縮形のまとめ指定 / refspec 先頭の +）
//   (b) 宛先が main の push（main, HEAD:main, x:main, refs/heads/main, :main, --delete main。引用符付きも含む）
//       --mirror / --all（--branches）は main を含むすべてのブランチを宛先にするので、常にブロックする
//   (c) 実行ディレクトリのブランチが main のときの commit / push / merge / cherry-pick / revert / am
//       実行ディレクトリは cwd を起点に、`cd <dir>` と `git -C <dir>` を順に反映して決める
// - ブロックしない:
//   引用符の中・ヒアドキュメントの本文・git 以外のコマンドの引数に現れる文字列、main- で始まるブランチ、
//   main 以外のブランチでの通常の commit / push
// - 範囲外（ここでは判定しない。GitHub のブランチ保護で守る）: bash -c "...", $(...), eval, git の alias
// - branchOf は「main 上での変更系サブコマンド」の判定が必要になったときだけ呼ぶ
import path from "node:path";

const MAIN_GUARDED = new Set(["commit", "push", "merge", "cherry-pick", "revert", "am"]);
const GIT_OPTS_WITH_VALUE = new Set(["--git-dir", "--work-tree", "--namespace", "--exec-path", "--super-prefix"]);
const PUSH_OPTS_WITH_VALUE = new Set(["-o", "--push-option", "--repo", "--receive-pack", "--exec"]);

/**
 * 簡易シェルトークナイザ。クォート外の制御演算子でコマンドを区切り、各コマンドを単語配列で返す。
 * リダイレクトとその対象、ヒアドキュメント本文は除く。
 * @param {string} src
 * @returns {string[][]}
 */
export function tokenize(src) {
  const commands = [];
  let words = [];
  let cur = "";
  let inWord = false;
  let skipNextWord = false; // リダイレクト対象
  const pendingHeredocs = []; // { delim, stripTabs }
  let i = 0;
  const n = src.length;

  const flushWord = () => {
    if (inWord) {
      if (skipNextWord) skipNextWord = false;
      else words.push(cur);
    }
    cur = "";
    inWord = false;
  };
  const endCommand = () => {
    flushWord();
    skipNextWord = false;
    if (words.length > 0) commands.push(words);
    words = [];
  };
  const skipHeredocBodies = () => {
    for (const { delim, stripTabs } of pendingHeredocs) {
      while (i < n) {
        let end = src.indexOf("\n", i);
        if (end === -1) end = n;
        let line = src.slice(i, end);
        i = Math.min(end + 1, n);
        if (line.endsWith("\r")) line = line.slice(0, -1);
        if (stripTabs) line = line.replace(/^\t+/, "");
        if (line === delim) break;
      }
    }
    pendingHeredocs.length = 0;
  };

  while (i < n) {
    const c = src[i];
    if (c === "'") {
      inWord = true;
      const end = src.indexOf("'", i + 1);
      if (end === -1) {
        cur += src.slice(i + 1);
        i = n;
      } else {
        cur += src.slice(i + 1, end);
        i = end + 1;
      }
    } else if (c === '"') {
      inWord = true;
      i++;
      while (i < n && src[i] !== '"') {
        if (src[i] === "\\" && i + 1 < n && '"\\$`'.includes(src[i + 1])) {
          cur += src[i + 1];
          i += 2;
        } else if (src[i] === "\\" && src[i + 1] === "\n") {
          i += 2;
        } else {
          cur += src[i++];
        }
      }
      i++; // 閉じ引用符
    } else if (c === "\\") {
      if (src[i + 1] === "\n") {
        i += 2;
      } else if (i + 1 < n) {
        inWord = true;
        cur += src[i + 1];
        i += 2;
      } else {
        i++;
      }
    } else if (c === "#" && !inWord) {
      while (i < n && src[i] !== "\n") i++;
    } else if (c === " " || c === "\t" || c === "\r") {
      flushWord();
      i++;
    } else if (c === "\n") {
      endCommand();
      i++;
      skipHeredocBodies();
    } else if (c === ";") {
      endCommand();
      i++;
    } else if (c === "&" || c === "|") {
      endCommand();
      i += src[i + 1] === c ? 2 : 1;
    } else if (c === "<" || c === ">") {
      // 直前が数字だけの単語（2> など）はファイル記述子なので捨てる
      if (inWord && /^\d+$/.test(cur)) {
        cur = "";
        inWord = false;
      }
      flushWord();
      if (src.startsWith("<<<", i)) {
        i += 3;
        skipNextWord = true;
      } else if (src.startsWith("<<", i)) {
        i += 2;
        let stripTabs = false;
        if (src[i] === "-") {
          stripTabs = true;
          i++;
        }
        while (src[i] === " " || src[i] === "\t") i++;
        // 区切り語を読む（引用符は外す）
        let delim = "";
        while (i < n && !/[\s;&|<>]/.test(src[i])) {
          if (src[i] === "'" || src[i] === '"') {
            const q = src[i];
            const end = src.indexOf(q, i + 1);
            const stop = end === -1 ? n : end;
            delim += src.slice(i + 1, stop);
            i = stop + 1;
          } else if (src[i] === "\\" && i + 1 < n) {
            delim += src[i + 1];
            i += 2;
          } else {
            delim += src[i++];
          }
        }
        pendingHeredocs.push({ delim, stripTabs });
      } else {
        i += src.startsWith(">>", i) ? 2 : 1;
        if (src[i] === "&") i++; // >&2 など
        skipNextWord = true;
      }
    } else {
      inWord = true;
      cur += c;
      i++;
    }
  }
  endCommand();
  return commands;
}

const block = (reason) => ({ blocked: true, reason });
const ALLOW = { blocked: false };

/** push の宛先 refspec が main か。 */
function refspecTargetsMain(spec) {
  const dest = spec.includes(":") ? spec.slice(spec.indexOf(":") + 1) : spec;
  return dest.replace(/^\+/, "").replace(/^refs\/heads\//, "") === "main";
}

/** git のグローバルオプションを読み、{ dir, sub, args } を返す。args はサブコマンド以降。 */
function parseGit(words, dir) {
  let i = 1;
  let gitDir = dir;
  while (i < words.length && words[i].startsWith("-")) {
    const w = words[i];
    if (w === "-C") {
      if (i + 1 < words.length) gitDir = path.resolve(gitDir, words[i + 1]);
      i += 2;
    } else if (w === "-c" || GIT_OPTS_WITH_VALUE.has(w)) {
      i += 2;
    } else {
      i += 1;
    }
  }
  return { dir: gitDir, sub: words[i], args: words.slice(i + 1) };
}

/** push の引数を検査する。ブロックすべきなら reason、そうでなければ null。 */
function checkPush(args) {
  // --mirror / --all は main を含む全ブランチが宛先になる（--mirror はリモートの main の上書き・削除もありうる）
  if (args.some((a) => a === "--mirror" || a === "--all" || a === "--branches")) {
    return "`git push --mirror` / `--all` は main を含むすべてのブランチを push するため禁止です。push したいブランチだけを `git push -u origin HEAD` で push してください。";
  }
  let force = false;
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--") {
      positional.push(...args.slice(i + 1));
      break;
    }
    if (a === "--force" || a.startsWith("--force-with-lease")) force = true;
    else if (PUSH_OPTS_WITH_VALUE.has(a)) i++;
    else if (/^-[A-Za-z]+$/.test(a)) {
      if (a.includes("f")) force = true;
    } else if (a.startsWith("-")) {
      // 値を取らないその他のオプション（--delete, --set-upstream, --no-verify など）
    } else positional.push(a);
  }
  const refspecs = positional.slice(1);
  if (force || refspecs.some((r) => r.startsWith("+"))) {
    return "force push は禁止です。通常の `git push` を使うか、履歴を書き換えない形（新しい commit の追加や revert）で対応してください。";
  }
  if (refspecs.some(refspecTargetsMain)) {
    return "main への push（削除を含む）は禁止です。`git switch -c feat/<issue番号>-<slug>` でブランチを切り、そのブランチを push して PR を作ってください。";
  }
  return null;
}

const GIT_NAME = /^git(\.exe)?$/i;
const ENV_ASSIGN = /^[A-Za-z_][A-Za-z0-9_]*=/;

/**
 * コマンド文字列を評価し、ブロックすべきかを返す（純粋関数）。
 * @param {string} command シェルのコマンド文字列
 * @param {{ cwd: string, branchOf: (absDir: string) => (string | null | undefined) }} ctx
 * @returns {{ blocked: false } | { blocked: true, reason: string }}
 * @throws {TypeError} 事前条件違反
 */
export function evaluateCommand(command, ctx) {
  if (typeof command !== "string") throw new TypeError("command は string である必要があります");
  if (ctx == null || typeof ctx.cwd !== "string" || !path.isAbsolute(ctx.cwd)) {
    throw new TypeError("cwd は絶対パスの string である必要があります");
  }
  if (typeof ctx.branchOf !== "function") throw new TypeError("branchOf は関数である必要があります");

  let dir = ctx.cwd;
  for (const raw of tokenize(command)) {
    let k = 0;
    while (k < raw.length && ENV_ASSIGN.test(raw[k])) k++;
    const words = raw.slice(k);
    if (words.length === 0) continue;

    if (words[0] === "cd") {
      if (words[1] !== undefined) dir = path.resolve(dir, words[1]);
      continue;
    }
    if (!GIT_NAME.test(path.basename(words[0]))) continue;

    const git = parseGit(words, dir);
    // git -C <dir> の効果はそのコマンド限り（以降のコマンドの dir には持ち越さない）
    if (git.sub === "push") {
      const reason = checkPush(git.args);
      if (reason) return block(reason);
    }
    if (MAIN_GUARDED.has(git.sub) && ctx.branchOf(git.dir) === "main") {
      return block(
        `main ブランチ上での ${git.sub} は禁止です。先に \`git switch -c feat/<issue番号>-<slug>\` してください。`,
      );
    }
  }
  return ALLOW;
}
