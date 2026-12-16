// Stop: 変更がある側（backend/frontend）の unit テストを実行し、失敗したら Claude に継続させる。
// - stop_hook_active なら即終了（無限ループ防止。2 回目の Stop では必ず止まる）
// - 前回 green になった差分と同一ならスキップ（毎ターンの再実行を防ぐ）
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readHookInput, projectDir, tryExec, run, isWindows } from "./lib.mjs";

const input = readHookInput();
if (input.stop_hook_active) process.exit(0);

const status = tryExec("git", ["status", "--porcelain", "-uall"]);
if (!status) process.exit(0);
const changed = status.split("\n").map((l) => l.slice(3).replace(/^"|"$/g, ""));

const diffKey = createHash("sha256")
  .update(status)
  .update(tryExec("git", ["diff", "HEAD"], { maxBuffer: 64 * 1024 * 1024 }) ?? "")
  .digest("hex");
const cacheDir = path.join(projectDir, ".claude", "hooks", ".cache");
const cacheFile = path.join(cacheDir, "last-green");
if (existsSync(cacheFile) && readFileSync(cacheFile, "utf8") === diffKey) process.exit(0);

const failures = [];
const backend = path.join(projectDir, "backend");
if (changed.some((f) => f.startsWith("backend/")) && existsSync(path.join(backend, "gradlew"))) {
  const r = run(isWindows ? "gradlew.bat" : "./gradlew", ["test", "-q", "--console=plain"], backend);
  if (!r.ok) failures.push(`backend: ./gradlew test が失敗\n${r.output.slice(-4000)}`);
}
const frontend = path.join(projectDir, "frontend");
if (changed.some((f) => f.startsWith("frontend/")) && existsSync(path.join(frontend, "node_modules"))) {
  const r = run("npm", ["test", "--silent"], frontend);
  if (!r.ok) failures.push(`frontend: npm test が失敗\n${r.output.slice(-4000)}`);
}

if (failures.length > 0) {
  console.log(JSON.stringify({
    decision: "block",
    reason: `unit テストが失敗しています。原因を調べて修正してください（意図的な red なら、その旨を報告して終了してよい）。\n\n${failures.join("\n\n")}`,
  }));
} else {
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(cacheFile, diffKey);
}
process.exit(0);
