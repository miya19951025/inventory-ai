// PostToolUse(Edit|Write): 編集されたファイル 1 つだけを整形する。失敗しても編集は妨げない。
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readHookInput, projectDir, run, isInside } from "./lib.mjs";

const GJF_VERSION = "2.0.0";
const FORMAT_TIMEOUT_MS = 45_000;
const rawPath = readHookInput()?.tool_input?.file_path;
if (!rawPath) process.exit(0);
const file = path.resolve(projectDir, rawPath);
if (!existsSync(file)) process.exit(0);

const ext = path.extname(file);
const frontendDir = path.join(projectDir, "frontend");

try {
  if ([".ts", ".tsx", ".js", ".jsx", ".css", ".json", ".md"].includes(ext) && isInside(frontendDir, file)) {
    // .cmd ラッパーを経由すると shell が必要になるため、node で prettier 本体を直接起動する（shell 不使用）
    const prettier = path.join(frontendDir, "node_modules", "prettier", "bin", "prettier.cjs");
    if (existsSync(prettier)) {
      run(process.execPath, [prettier, "--write", "--log-level", "warn", file], { cwd: frontendDir, timeoutMs: FORMAT_TIMEOUT_MS });
    }
  } else if (ext === ".java") {
    const jar = await ensureGjf();
    if (jar) {
      const r = run("java", [...gjfJvmFlags(), "-jar", jar, "--replace", file], { cwd: projectDir, timeoutMs: FORMAT_TIMEOUT_MS });
      if (!r.ok) process.stderr.write(`[format] google-java-format failed:\n${r.output.slice(0, 2000)}\n`);
    }
  }
} catch (e) {
  process.stderr.write(`[format] skipped: ${e}\n`);
}
process.exit(0);

async function ensureGjf() {
  const dir = path.join(projectDir, ".claude", "hooks", ".cache");
  const jar = path.join(dir, `google-java-format-${GJF_VERSION}-all-deps.jar`);
  if (existsSync(jar)) return jar;
  mkdirSync(dir, { recursive: true });
  const url = `https://github.com/google/google-java-format/releases/download/v${GJF_VERSION}/google-java-format-${GJF_VERSION}-all-deps.jar`;
  const res = await fetch(url);
  if (!res.ok) return null;
  writeFileSync(jar, Buffer.from(await res.arrayBuffer()));
  return jar;
}

function gjfJvmFlags() {
  return ["api", "code", "file", "parser", "tree", "util"].map(
    (p) => `--add-exports=jdk.compiler/com.sun.tools.javac.${p}=ALL-UNNAMED`,
  );
}
