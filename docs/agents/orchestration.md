# Orchestrator and Subagent Model Routing

## Claude Code

- **Main session (Orchestrator):** run by the owner (Fable or Opus). Splits tasks, dispatches work to the right subagent, checks Opus's review and merge handoff, pushes `spec/<slug>`, and opens the PR.
- **Haiku (`medium` effort):** all read-only exploration, file reading, searching, and low-thinking tasks.
- **Sonnet (`medium` effort):** all code writing, feature implementation, and writing test cases.
- **Opus (`medium` effort):** code review, security review, bug finding, high-reasoning checks, and merging reviewed subagent work into `spec/<slug>` before handing back to the Main Orchestrator.
- **Hard rules:**
  - Never spawn Fable as a subagent (main session only).
  - Always run all subagents (Haiku, Sonnet, Opus) at `medium` effort.

## Antigravity CLI (`agy`)

- **Main session (Orchestrator):** Gemini 4 Neon (`medium` effort). Splits tasks, dispatches subagents via `invoke_subagent`, verifies reviews/merges, pushes `spec/<slug>`, and opens the PR.
- **Explorer & Implementer subagents:** `gemini-helium` (`medium` effort). Defined in `.agents/agents/explorer/agent.md` and `.agents/agents/implementer/agent.md`.
- **Reviewer/Merger subagent:** Gemini 4 Neon (`inherit`, `medium` effort, `readonly: false`). Defined in `.agents/agents/reviewer/agent.md`.
- **Hard rule:** All models, agents, and subagents always run at `medium` effort.

## Ticket workers (Orca runs)

- **Two workers per UI ticket:** the first builds it up to its review and hands off; a fresh one walks it and merges it. The lead may name one worker for the whole ticket in its brief when the walk is also small: at most three pages or dialogs, with no comparison against the old code. The number of files does not show how long a walk is.
- **Start reading:** a ticket worker reads its ticket and the plan sections the ticket names, gives its subagents their briefs by path, and leaves the source files to them. It opens the source lines it needs to check a fact before it asks the lead or accepts a finding.
- **Planners and checkers:** size a worker by what it must read as well as by what it writes: one planner for about five tickets, or about five follow-up lines grouped by the files they share, and one checker for about seven tickets. The lead splits any work expected to pass about 150k tokens before it starts; a handoff is only the safety net. Each brief names the tickets or lines and only the files or sections to read, and sends long documents to a search. One that must stop leaves its open edits worded, ready to paste. When rules are still open, the first planner settles only those, with their cases, and the next one reads its handoff, the rulings, the plan and only the stories of its own tickets. Workers that share no worktree or output file may run at the same time, three at most; planners on one plan file work one after the other, and the last one reads the whole plan once for contradictions between the parts.
- **Large walks:** a walk of about six steps or more at three widths gets two walk workers from the start, and the second merges. The brief names the few plan lines to walk, and a subagent makes the walk data.
- **Money writes:** the plan of a ticket that changes how money is saved holds a table of cases, each with what is stored and what the person reads: storage refuses, then recovers; the answer is lost; the check after the save fails; the row or its parent is deleted before the retry; pressed again in the open dialog, and after closing and opening it; "Use here" in another tab. Each case gets a test, or a line that says why it cannot happen. A later ruling that changes a case changes its row first, and is checked against the other rows.
- **Siblings of a fault:** when a planner proves a fault in one write, it lists every other button that saves in the same way and runs the same failing test on each that writes money. The plan gives each a ticket or a named later round. A new condition on one way of writing a row is treated the same: the lead lists every other way that writes or brings back that kind of row (record, edit, import, Undo, each Restore), and gives the condition to the ticket that holds it or to a named later round.
- **Commit before stopping:** a worker that builds commits on its task branch after each step and again at its limit, also with red tests. The message then starts with "Work in progress" and names what is red. Such a branch is not merged until a later commit is green. Its commits carry the co-author lines too; such a message never says that a check passed that did not.
- **Classes of a shared part:** a ticket that changes a class in `src/components/` searches all tests under `src/` for the old class name before its commit, and runs every test file that holds it for that part. An assertion that must change goes to the lead in one list.
- **Before the full-check lock:** merge the spec branch in, then run `npm run build:strict` and `npm run dupes` in the worktree, and `node scripts/check-trailers.mjs <worktree>` from the main checkout, without the lock. Join the queue only when all three are green. The contract map check waits until the code is merged into `dev` (`AGENTS.md`). If the spec branch moves while you wait, merge it in again under the lock.

## Lead handoff (Orca runs)

A lead session that orchestrates Orca workers for a spec hands off to a fresh lead this way:

- **When:** proactively around 200-245k tokens, at a clean phase boundary (threshold ~250k, hard cap 300k): no worker HOLD open and no consultant verdict pending. When one is pending, the handoff file lists each message id and the command that reads its reply (`orca orchestration inbox --terminal run:<run-id> --limit 20`); worker asks and verdicts sent to the old lead land there.
- **The handoff file stands on its own:** it carries every standing rule and decision that still holds, copied in from the older handoffs, and names the few files the next lead reads first. An older handoff file is never one of them.
- **Who starts the next lead:** the consultant, from depth 0, so every lead runs at depth 1. A lead started by a lead sits one level deeper; at Orca's nesting cap it can start no worker. Prefer a boundary with zero live workers.
- **Old terminal:** stays open while any worker it started is live, since that worker's asks and `worker_done` route to it.
- **Before closing:** the old lead sends every live worker and the consultant one line with the new lead's terminal handle. The new lead reads the run inbox first.
