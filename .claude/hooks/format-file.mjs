// PostToolUse(Edit|Write): 編集されたファイル 1 つだけを整形する。失敗しても編集は妨げない（常に exit 0）。
// - frontend 配下の TS/JS/CSS/JSON/MD: プロジェクトにインストール済みの prettier で整形する
// - Java: ここでは整形しない。backend の Gradle Spotless（`./gradlew spotlessApply`、`check` で検証）に任せる
//   理由: 外部からバイナリをダウンロードして実行しないため。整形のルールを build.gradle.kts の 1 か所にまとめるため
import { existsSync } from "node:fs";
import path from "node:path";
import { readHookInput, projectDir, run, isInside } from "./lib.mjs";

const FORMAT_TIMEOUT_MS = 45_000;
const PRETTIER_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".css", ".json", ".md"]);

const rawPath = readHookInput()?.tool_input?.file_path;
if (!rawPath) process.exit(0);
const file = path.resolve(projectDir, rawPath);
if (!existsSync(file)) process.exit(0);

const frontendDir = path.join(projectDir, "frontend");

try {
  if (PRETTIER_EXTS.has(path.extname(file)) && isInside(frontendDir, file)) {
    // .cmd ラッパーを経由すると shell が必要になるため、node で prettier 本体を直接起動する（shell 不使用）
    const prettier = path.join(frontendDir, "node_modules", "prettier", "bin", "prettier.cjs");
    if (existsSync(prettier)) {
      const r = run(process.execPath, [prettier, "--write", "--log-level", "warn", file], {
        cwd: frontendDir,
        timeoutMs: FORMAT_TIMEOUT_MS,
      });
      if (!r.ok) process.stderr.write(`[format] prettier failed:\n${r.output.slice(0, 2000)}\n`);
    }
  }
} catch (e) {
  process.stderr.write(`[format] skipped: ${e}\n`);
}
process.exit(0);
