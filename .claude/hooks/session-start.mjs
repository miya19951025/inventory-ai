// SessionStart: 自分に割り当てられた open Issue と、現在ブランチの PR 状態をコンテキストに出す。
import { tryExec, currentBranch } from "./lib.mjs";

const lines = [];
const branch = currentBranch();
if (branch) lines.push(`現在のブランチ: ${branch}`);

const issues = tryExec("gh", ["issue", "list", "--assignee", "@me", "--state", "open", "--limit", "10"]);
if (issues) lines.push("自分に割り当てられた open Issue:", issues);
const open = tryExec("gh", ["issue", "list", "--state", "open", "--limit", "15"]);
if (open) lines.push("open Issue（最新 15 件）:", open);

if (branch && branch !== "main") {
  const pr = tryExec("gh", ["pr", "view", "--json", "number,title,state,reviewDecision,statusCheckRollup",
    "--jq", '"PR #\\(.number) \\(.title) [\\(.state)] review=\\(.reviewDecision) checks=\\([.statusCheckRollup[]?.conclusion] | join(","))"']);
  if (pr) lines.push(pr);
}
if (lines.length) console.log(lines.join("\n"));
process.exit(0);
