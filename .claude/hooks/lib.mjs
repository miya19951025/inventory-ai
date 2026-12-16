// hooks 共通ユーティリティ。
// 方針: hook の不具合で Claude の作業全体を止めないよう、I/O を伴う関数は失敗時に null や ok:false を返す。
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

export const projectDir = path.resolve(process.env.CLAUDE_PROJECT_DIR ?? process.cwd());
export const isWindows = process.platform === "win32";

/** stdin のフック入力 JSON を読む。読めなければ空オブジェクト。 */
export function readHookInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8") || "{}");
  } catch {
    return {};
  }
}

/** コマンドを実行して stdout を返す（前後の空白は除去）。失敗時は null。シェルは使わない。 */
export function tryExec(cmd, args, opts = {}) {
  const out = tryExecRaw(cmd, args, opts);
  return out === null ? null : out.trim();
}

/** tryExec と同じだが、stdout を加工せずに返す（-z 出力の解析用）。 */
export function tryExecRaw(cmd, args, opts = {}) {
  try {
    return execFileSync(cmd, args, {
      cwd: projectDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 64 * 1024 * 1024,
      ...opts,
    });
  } catch {
    return null;
  }
}

// シェル経由で渡してよい引数（固定のフラグやタスク名だけ）。パスやユーザー入力は cwd オプションで渡す。
const SHELL_SAFE_ARG = /^[\w.=:/-]+$/;

/**
 * コマンドを実行して { ok, output, timedOut } を返す（output は stdout+stderr）。
 * - shell: Windows の .bat/.cmd（gradlew.bat, npm.cmd）を起動するときだけ true にする
 * - 事前条件: shell=true のとき、cmd と args はすべて SHELL_SAFE_ARG に一致すること（違反は TypeError）。
 *   シェルは引数を連結して解釈するため、空白やメタ文字を含む値でのインジェクションを防ぐ
 * - 事前条件: timeoutMs は正の整数
 */
export function run(cmd, args, { cwd, timeoutMs, shell = false }) {
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) throw new TypeError(`timeoutMs must be a positive integer: ${timeoutMs}`);
  if (shell && ![cmd, ...args].every((a) => SHELL_SAFE_ARG.test(a))) {
    throw new TypeError(`shell 実行に安全でない引数が含まれています: ${[cmd, ...args].join(" ")}`);
  }
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", shell, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 });
  const timedOut = r.error?.code === "ETIMEDOUT" || r.signal === "SIGTERM";
  return { ok: r.status === 0, output: `${r.stdout ?? ""}${r.stderr ?? ""}`, timedOut };
}

/** cwd（省略時はプロジェクト）での現在ブランチ。detached HEAD や git 管理外なら null。 */
export function currentBranch(cwd = projectDir) {
  return tryExec("git", ["branch", "--show-current"], { cwd }) || null;
}

/**
 * 作業ツリーで変更・追加されたファイル（projectDir からの相対パス、区切りは "/"）。
 * -z と core.quotepath=off により、空白や日本語を含むファイル名もそのまま返す。
 */
export function changedFiles() {
  const tracked = tryExecRaw("git", ["-c", "core.quotepath=off", "diff", "--name-only", "--relative", "-z", "HEAD"]) ?? "";
  const untracked = tryExecRaw("git", ["-c", "core.quotepath=off", "ls-files", "--others", "--exclude-standard", "-z"]) ?? "";
  return [...new Set([...tracked.split("\0"), ...untracked.split("\0")].filter(Boolean))];
}

/** child が dir の配下（dir 自身は含まない）にあるか。前方一致ではなく path.relative で判定する。 */
export function isInside(dir, child) {
  const r = path.relative(path.resolve(dir), path.resolve(child));
  return r !== "" && !r.startsWith("..") && !path.isAbsolute(r);
}
