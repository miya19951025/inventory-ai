// SessionStart: 自分に割り当てられた open Issue と、現在ブランチの PR 状態をコンテキストに出す。
import { tryExec, currentBranch } from "./lib.mjs";

const lines = [];
const branch = currentBranch();
if (branch) lines.push(`現在のブランチ: ${branch}`);

// 1 回の API 呼び出しで、担当者付きの一覧を取得する
const issues = tryExec("gh", ["issue", "list", "--state", "open", "--limit", "20", "--json", "number,title,labels,assignees",
  "--jq", '.[] | "#\\(.number) \\(.title) [\\([.labels[].name] | join(","))] \\(if (.assignees | length) > 0 then "@" + ([.assignees[].login] | join(",@")) else "未割当" end)"']);
if (issues) lines.push("open Issue（最新 20 件）:", issues);

if (branch && branch !== "main") {
  const pr = tryExec("gh", ["pr", "view", "--json", "number,title,state,reviewDecision,statusCheckRollup",
    "--jq", '"PR #\\(.number) \\(.title) [\\(.state)] review=\\(.reviewDecision) checks=\\([.statusCheckRollup[]?.conclusion] | join(","))"']);
  if (pr) lines.push(pr);
}
if (lines.length) console.log(lines.join("\n"));
process.exit(0);
