// guard-core.mjs の契約を検証するテスト。実行: node --test ".claude/hooks/*.test.mjs"
//
// 契約: evaluateCommand(command, { cwd, branchOf }) → { blocked: false } | { blocked: true, reason: string }
// - 純粋関数。git も実行せず、ファイルにも触れない。ブランチの判定は引数 branchOf(absDir) に委ねる
// - 事前条件: command は string、cwd は絶対パスの string、branchOf は関数（違反したら TypeError）
// - ブロックする:
//   (a) force push（-f / --force / --force-with-lease / -uf などの短縮形のまとめ指定 / refspec 先頭の +）
//   (b) 宛先が main の push（main, HEAD:main, x:main, refs/heads/main, :main, --delete main。引用符付きも含む）
//       --mirror / --all は main を含むすべてのブランチを宛先にするので、常にブロックする
//   (c) 実行ディレクトリのブランチが main のときの commit / push / merge / cherry-pick / revert / am
//       実行ディレクトリは cwd を起点に、`cd <dir>` と `git -C <dir>` を順に反映して決める
// - ブロックしない:
//   引用符の中・ヒアドキュメントの本文・git 以外のコマンドの引数に現れる文字列、main- で始まるブランチ、
//   main 以外のブランチでの通常の commit / push
// - 範囲外（ここでは判定しない。GitHub のブランチ保護で守る）: bash -c "...", $(...), eval, git の alias
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { evaluateCommand } from "./guard-core.mjs";

const ROOT = path.resolve("/repo");
const WT = path.resolve("/wt-feat");
const MAINWT = path.resolve("/wt-main");

/** cwd のブランチを返すテスト用の branchOf。未知のディレクトリは null（git 管理外）。 */
function branches(map) {
  return (dir) => map[path.resolve(dir)] ?? null;
}

const onFeat = { cwd: ROOT, branchOf: branches({ [ROOT]: "feat/1-x", [WT]: "feat/2-y", [MAINWT]: "main" }) };
const onMain = { cwd: ROOT, branchOf: branches({ [ROOT]: "main", [WT]: "feat/2-y", [MAINWT]: "main" }) };

const blockedOnFeat = [
  "git push --force origin feat/1-x",
  "git push -f",
  "git push -uf origin HEAD",
  "git push --force-with-lease",
  "git push --force-with-lease=feat/1-x origin feat/1-x",
  "git push origin +feat/1-x:feat/1-x",
  "git push origin +HEAD",
  "git push origin main",
  "git push -u origin main",
  "git push origin HEAD:main",
  "git push origin feat/1-x:main",
  "git push origin HEAD:refs/heads/main",
  "git push origin refs/heads/main",
  "git push origin :main",
  "git push --delete origin main",
  "git push origin -d main",
  'git push origin "main"',
  "git push origin 'HEAD:main'",
  "git status && git push origin main",
  "git add -A; git push -f",
  "git push --mirror",
  "git push --mirror origin",
  "git push --all origin",
  "git push origin --all",
  "git -C /wt-main commit -m x",
  "cd /wt-main && git commit -m x",
  `git -C "${MAINWT}" push`,
];

const allowedOnFeat = [
  "git status",
  "git commit -m x",
  'git commit -m "fix: never git push -f to main"',
  'git commit -m "a; git push --force origin main"',
  "git commit -F - <<'EOF'\nmsg: git push --force origin main\nEOF",
  "git push -u origin HEAD",
  "git push origin feat/1-x",
  "git push origin main-fix",
  "git push origin feat/main",
  "git push origin HEAD:feat/main-thing",
  'echo "git push -f origin main"',
  "grep -r 'git push --force' .",
  "git log main..HEAD",
  "git diff main...HEAD",
  "git switch main",
  "git fetch origin main",
  "git pull --ff-only",
];

const blockedOnMain = [
  "git commit -m x",
  "git commit --allow-empty -m test",
  "git push",
  "git push -u origin HEAD",
  "git merge feat/1-x",
  "git cherry-pick abc123",
  "git revert HEAD",
  "git am < patch",
  "git -c user.name=x commit -m y",
];

const allowedOnMain = [
  "git status",
  "git pull --ff-only",
  "git switch -c feat/3-z",
  "git log --oneline",
  `git -C "${WT}" commit -m x`,
  `cd "${WT}" && git commit -m x && git push -u origin HEAD`,
  "node --test .claude/hooks/",
];

for (const cmd of blockedOnFeat) {
  test(`feat 上でブロック: ${JSON.stringify(cmd)}`, () => {
    const r = evaluateCommand(cmd, onFeat);
    assert.equal(r.blocked, true);
    assert.equal(typeof r.reason, "string");
    assert.ok(r.reason.length > 0);
  });
}
for (const cmd of allowedOnFeat) {
  test(`feat 上で許可: ${JSON.stringify(cmd)}`, () => {
    assert.deepEqual(evaluateCommand(cmd, onFeat), { blocked: false });
  });
}
for (const cmd of blockedOnMain) {
  test(`main 上でブロック: ${JSON.stringify(cmd)}`, () => {
    assert.equal(evaluateCommand(cmd, onMain).blocked, true);
  });
}
for (const cmd of allowedOnMain) {
  test(`main 上で許可: ${JSON.stringify(cmd)}`, () => {
    assert.deepEqual(evaluateCommand(cmd, onMain), { blocked: false });
  });
}

test("git 管理外（branchOf が null）では commit をブロックしない", () => {
  assert.deepEqual(evaluateCommand("git commit -m x", { cwd: ROOT, branchOf: () => null }), { blocked: false });
});

test("空文字列は許可", () => {
  assert.deepEqual(evaluateCommand("", onFeat), { blocked: false });
});

test("事前条件違反は TypeError", () => {
  assert.throws(() => evaluateCommand(undefined, onFeat), TypeError);
  assert.throws(() => evaluateCommand("git status", { cwd: "relative/dir", branchOf: () => null }), TypeError);
  assert.throws(() => evaluateCommand("git status", { cwd: ROOT }), TypeError);
});

test("純粋関数: branchOf は判定に必要なディレクトリでだけ呼ばれ、git 以外のコマンドでは呼ばれない", () => {
  let calls = 0;
  evaluateCommand("ls -la && echo hi", { cwd: ROOT, branchOf: () => { calls++; return "main"; } });
  assert.equal(calls, 0);
});
