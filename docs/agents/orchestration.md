# Orchestration — for Boss Men and Leads

Who starts whom, the role line and the Worker rules stand in `AGENTS.md`. Every number and model stands in [`.agents/workflow.config.json`](../../.agents/workflow.config.json).

## 1. Starting sessions

- "Boss Man" in a Lead's rules means whoever started that Lead: Boss Man or a Sub Boss Man.
- The guard reads the target from the `ROLE:` line and refuses a brief without one. With `--spec-file`, write the file first, in a command of its own. Never reuse a session for another role.
- Start every Worker in the main checkout, never inside `.worktrees/` (no hooks there). The brief names the worktree to edit.
- Skills that start helper agents, such as `code-review`, are for Leads only.
- The Owner may start any session.

## 2. Caps

- Re-read the config before every start; obey its caps and `throttleMode`. The guard refuses a start above `maxConcurrentLeads`, `maxTotalWorkers` or `maxLeadsPerSubBossman`: release a finished one first, also to replace it. It only warns above `maxWorkersPerLead` and cannot see a reopened session, so count those yourself.
- `null` means no cap. A missing or misspelt setting goes to the Owner, never replaced by a guess.
- `graceful-drain`: after a cap is lowered, running Workers finish and none start until the count is below it. `immediate-stop` only when the Owner asks for it.

## 3. Platform and model

Start Leads and Workers on `leadAndWorkerPlatform`, unless the Owner says otherwise, with the model and effort of their role in `models.<platform>` (a Sub Boss Man: `bossManDefault`).

## 4. Worker size, retries, unfinished work

Split a brief before you start the Worker if it breaks one of these:

1. **One concern**, with no design choice left open.
2. **Files:** about `taskSizing.targetChangedFiles`, never above `maxChangedFiles`, tests included. Only exception: one mechanical change, such as a rename, and nothing else in that task.
3. **Reading:** the brief lists exact files and sections, at most `taskSizing.maxReadFiles`. If more is needed, an `explorer` reads first and the Worker gets its handover file. For building and review briefs, the Lead looks the places up once, in `docs/CODE-MAP.md` and with `spannercg_explore` (`repo: "exospine"`; load it with ToolSearch if needed), and writes each as `path:line` with the helpers to reuse, so that no Worker searches for them again. Blind QA gets only what its role may read.
4. **Tokens:** fits `contextLimits.worker.targetBudgetK`.
5. **Tests:** one group of behaviour per `test-writer`. Shared test setup is its own task, merged first.

- **Reviews are split before they start, like any other brief.** List what the reviewer must read: changed files, the callers to check, the spec sections. If that is more than `taskSizing.maxReadFiles` files, or by file size (about 3 characters per token) would not fit `contextLimits.worker.targetBudgetK` with room to think, split it by area or by question, one reviewer each, and give one of them the joints between the parts. Never one reviewer for a whole branch or contract. A reviewer who sees that the rest will not fit stops, reports what is checked and names what is left.
- **Explorer:** one for one large list, within `taskSizing.explorerMaxReadFiles` and `contextLimits.explorer`. It brings facts; the Lead judges.
- **Fix rounds:** a Worker past `targetBudgetK` gets no more work; a fresh one fixes from the review report.
- **Silent Worker:** look into it after `watchdog.workerStallTimeoutMinutes`; replace a dead one.
- **Retries:** after `retries.leadEscalateAfterWorkerFails` Workers failed the same task, stop and escalate to whoever started you.
- **Unfinished work:** commit it on the task branch as `Work in progress: ...`, naming what is missing or red, with the co-author lines. Never merge it until a later commit is green.

## 5. Handoff

- At `proactiveHandoffK` of your `contextLimits` entry, start nothing new and hand off. Never reach `hardCapK`. A session without a role has the `bossMan` limits.
- **Lead:** write one self-contained file in `.tmp/` with every standing rule, decision, open check and next step (no chain to older files), and send its path to whoever started you. They start the next Lead.
- Before closing, the old Lead sends every live Worker and whoever started it the new Lead's handle. The new Lead first reads `orca orchestration inbox --terminal run:<run-id> --limit 20`.
- The old tab stays open while a live Worker still reports to it.

## 6. Closing sessions

Close a session as soon as its report is read; a successor takes over this duty.

| Finished session | Closed by | How |
| --- | --- | --- |
| Worker | Its Lead | `orca orchestration worker-release --dispatch <id>` |
| Lead | Whoever started it, or their successor | `orca orchestration worker-release --dispatch <id>` |
| Sub Boss Man at `DONE` or replaced, old Boss Man | Boss Man | `orca terminal close --terminal <handle>` |
| Server, test browser, shell tab | Whoever opened it, before reporting | Stop the program, close the tab |

- **First check:** report read, work committed or noted as dropped, no live session still reports to it.
- `--keep-open` only for a follow-up that comes next.
- **Dead or stuck:** save what is useful, `worker-stop`, `worker-release`, then start the replacement.
- **Sweep** at every watchdog check and before your own report or handoff: compare `orca terminal list --environment local` and `orca orchestration worker-list` with the live work; close your leftovers, merged worktrees and branches. At the end only `BOSS MAN` and `OPENBOT` are open.
- **Never close** `OPENBOT`, a tab the Owner opened, a working session, or one you cannot place: name that one to the Owner, or in the briefing while they are away.

## 7. Messages

Every message makes the receiver read its whole context again, so send few and put everything in them.

- **Write up only for:** a question you cannot answer from the spec, a fault in the app or a risk to data, something another Lead waits for, a handoff, `worker_done`. Nothing else: no progress, no "merged", no "started", no thanks.
- **Collect:** small news goes into your report or handoff file, and several questions into one message with your recommendation for each.
- **Waiting:** a message wakes you by itself. Do not poll with `check`, `inbox`, `terminal read` or `sleep`; look only at the times set in `watchdog`.
- **Briefs** ask for no other messages than these.
