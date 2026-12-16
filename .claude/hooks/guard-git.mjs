// PreToolUse(Bash): main への commit/push と force push をブロックする（exit 2 = ブロック）。
// 判定ロジックは guard-core.mjs（純粋関数）。ここは入出力だけの薄いラッパー。
import { readHookInput, currentBranch } from "./lib.mjs";
import { evaluateCommand } from "./guard-core.mjs";

const input = readHookInput();
const command = input?.tool_input?.command ?? "";
const cwd = input?.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();

let result;
try {
  result = evaluateCommand(command, { cwd, branchOf: (dir) => currentBranch(dir) });
} catch (e) {
  // hook の不具合で作業全体を止めないため、安全側（許可）に倒す
  process.stderr.write(`[guard-git] 警告: 判定に失敗したため許可します: ${e?.message ?? e}\n`);
  process.exit(0);
}

if (result.blocked) {
  process.stderr.write(`[guard-git] ${result.reason}\n`);
  process.exit(2);
}
process.exit(0);
