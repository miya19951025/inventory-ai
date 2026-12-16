// Stop: 変更がある側（backend/frontend）の unit テストを実行し、失敗したら Claude に継続させる。
// - stop_hook_active なら即終了（無限ループ防止。2 回目の Stop では必ず止まる）
// - 前回 green になったときと作業ツリーの内容が同じならスキップ（毎ターンの再実行を防ぐ）
//   鍵 = 変更ファイル一覧 + 追跡ファイルの diff + 未追跡ファイルの中身
// - 全体の締め切りは settings.json の timeout（600 秒）より短い DEADLINE_MS。各テストには残り時間だけを渡す
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readHookInput, projectDir, tryExecRaw, run, isWindows, changedFiles } from "./lib.mjs";

const DEADLINE_MS = 540_000;
const startedAt = Date.now();
const remainingMs = () => Math.max(1, DEADLINE_MS - (Date.now() - startedAt));

const input = readHookInput();
if (input.stop_hook_active) process.exit(0);

const changed = changedFiles();
if (changed.length === 0) process.exit(0);

const key = treeKey(changed);
const cacheDir = path.join(projectDir, ".claude", "hooks", ".cache");
const cacheFile = path.join(cacheDir, "last-green");
if (existsSync(cacheFile) && readFileSync(cacheFile, "utf8") === key) process.exit(0);

const suites = [
  {
    name: "backend",
    applies: changed.some((f) => f.startsWith("backend/")) && existsSync(path.join(projectDir, "backend", "gradlew")),
    cwd: path.join(projectDir, "backend"),
    cmd: isWindows ? "gradlew.bat" : "./gradlew",
    args: ["test", "-q", "--console=plain"],
    label: "./gradlew test",
  },
  {
    name: "frontend",
    applies: changed.some((f) => f.startsWith("frontend/")) && existsSync(path.join(projectDir, "frontend", "node_modules")),
    cwd: path.join(projectDir, "frontend"),
    cmd: "npm",
    args: ["test", "--silent"],
    label: "npm test",
  },
];

const failures = [];
const timeouts = [];
for (const s of suites.filter((s) => s.applies)) {
  const r = run(s.cmd, s.args, { cwd: s.cwd, timeoutMs: remainingMs(), shell: isWindows });
  if (r.timedOut) timeouts.push(s.name);
  else if (!r.ok) failures.push(`${s.name}: ${s.label} が失敗\n${r.output.slice(-4000)}`);
}

if (failures.length > 0) {
  console.log(JSON.stringify({
    decision: "block",
    reason: `unit テストが失敗しています。原因を調べて修正してください（意図的な red なら、その旨を報告して終了してよい）。\n\n${failures.join("\n\n")}`,
  }));
} else if (timeouts.length > 0) {
  // 時間切れは失敗と区別し、Claude を止めずに知らせるだけにする（キャッシュもしない）
  console.error(`[stop-tests] ${timeouts.join(", ")} のテストが ${DEADLINE_MS / 1000} 秒以内に終わらなかったため、結果を判定できませんでした。`);
} else {
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(cacheFile, key);
}
process.exit(0);

/** 作業ツリーの「テスト結果に影響しうる状態」のハッシュ。 */
function treeKey(files) {
  const h = createHash("sha256");
  h.update(files.join("\0"));
  h.update(tryExecRaw("git", ["diff", "HEAD"]) ?? "");
  const untracked = (tryExecRaw("git", ["ls-files", "--others", "--exclude-standard", "-z"]) ?? "").split("\0").filter(Boolean);
  for (const f of untracked) {
    const abs = path.join(projectDir, f);
    try {
      if (statSync(abs).isFile()) h.update(f).update(readFileSync(abs));
    } catch {
      h.update(`${f}:unreadable`);
    }
  }
  return h.digest("hex");
}
