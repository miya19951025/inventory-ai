// hooks 共通ユーティリティ。どの関数も例外を外へ投げず、失敗時は安全側（何もしない）に倒す。
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

export const projectDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
export const isWindows = process.platform === "win32";

/** stdin のフック入力 JSON を読む。読めなければ空オブジェクト。 */
export function readHookInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8") || "{}");
  } catch {
    return {};
  }
}

/** コマンドを実行して stdout を返す。失敗時は null。 */
export function tryExec(cmd, args, opts = {}) {
  try {
    return execFileSync(cmd, args, {
      cwd: projectDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      ...opts,
    }).trim();
  } catch {
    return null;
  }
}

/** コマンドを実行して { ok, output } を返す（stdout+stderr を結合）。 */
export function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, {
    cwd,
    encoding: "utf8",
    shell: isWindows,
    timeout: 9 * 60 * 1000,
  });
  return { ok: r.status === 0, output: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

/** cwd（省略時はプロジェクト）での現在ブランチ。worktree でも正しく判定するため cwd を渡す。 */
export function currentBranch(cwd = projectDir) {
  return tryExec("git", ["branch", "--show-current"], { cwd });
}

/** 作業ツリーで変更・追加されたファイル（リポジトリ相対パス）。 */
export function changedFiles() {
  const tracked = tryExec("git", ["diff", "--name-only", "HEAD"]) ?? "";
  const untracked = tryExec("git", ["ls-files", "--others", "--exclude-standard"]) ?? "";
  return [...tracked.split("\n"), ...untracked.split("\n")].filter(Boolean);
}

export const rel = (p) => path.relative(projectDir, p).replaceAll("\\", "/");
