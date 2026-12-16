// PreToolUse(Bash): main への commit/push と force push をブロックする（exit 2 = ブロック）。
import { readHookInput, currentBranch } from "./lib.mjs";

const cmd = readHookInput()?.tool_input?.command ?? "";
const block = (reason) => {
  process.stderr.write(`[guard-git] ${reason}\n`);
  process.exit(2);
};

const segments = cmd.split(/&&|\|\||;|\n/).map((s) => s.trim());
for (const s of segments) {
  if (!/\bgit\b/.test(s)) continue;
  const isPush = /\bgit\s+(-\S+\s+)*push\b/.test(s);
  const isCommit = /\bgit\s+(-\S+\s+)*commit\b/.test(s);
  if (isPush && /(\s--force\b|\s-f\b|\s--force-with-lease\b|\s\+\S+)/.test(s)) {
    block("force push は禁止です。");
  }
  if (isPush && /\s(origin\s+)?(HEAD:)?main\b/.test(s)) {
    block("main への push は禁止です。feat/<issue>-<slug> ブランチを切って PR を作ってください。");
  }
  if ((isCommit || isPush) && currentBranch() === "main") {
    block("main ブランチ上での commit/push は禁止です。先に `git switch -c feat/<issue番号>-<slug>` してください。");
  }
}
process.exit(0);
