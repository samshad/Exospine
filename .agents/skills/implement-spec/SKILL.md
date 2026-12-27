---
name: implement-spec
description: "Implement the result of /to-spec and /to-tickets in code. Use only when the owner, the overseer, the lead or Boss Man names this skill, in a message or a brief; never start it on your own."
---

You have been provided a spec. This spec should have tickets associated with it, describing how to implement the spec.

The issue tracker should have been provided to you. If not, tell the user to run `/setup-matt-pocock-skills`.

The goal is the entire spec implemented on a single **integration branch**, with every ticket resolved the way the issue tracker closes work.

The tickets are not a list of steps. They are a **task graph** with blocking relationships between them. This means there is always a **frontier** of tickets which are ready to be grabbed.

Each ticket's code goes to its own implementer subagent (step 5), and each merge to a merger subagent (step 6), each started with a fresh context window. Do coordination work yourself: reading the spec, keeping `run-state.md`, answering a subagent's question, a one-line plan correction. Brief each subagent fully the first time, and don't redo its work once it reports.

Communication to and from subagents should be sparse. Communicate primarily through **context pointers**: to the spec, tickets, research notes, and previous commits. Don't duplicate information already available via pointers. After an `ask`, a subagent ends its turn and does nothing else until the answer comes: it never marks an answer provisional, and never reports done with a question open.

**Implementer subagents** should be run in the background where possible for maximum concurrency.

## Steps

1. Read the spec and tickets to understand the task graph. If the spec has no build plan yet, write one with a subagent briefed with [`write-plan.md`](write-plan.md). Pick the run's **notes folder**, `.tmp/<spec-slug>/`; every subagent writes its handoffs and reviews there. Keep `{notes}/run-state.md` as the run's standing record: the owner's guardrails, a ticket table (key, branch, status, merge sha), the owner decisions, and the next step. Update it after every merge, so a lost session resumes from it.

2. **Plan check.** If the spec has a build plan, dispatch one fresh review subagent briefed with [`plan-check.md`](plan-check.md). Correct the plan for every **fix** finding and ask the user about each **owner** finding. A plan gap with no source line is an **owner** question; the fixer never settles it. When a fix moves work between tickets, comment on each affected ticket that the build plan is the contract where the ticket differs. Done when no finding is left open, before any implementer starts.

3. (optional) Use an **exploration subagent** to conduct any exploration required by the tickets - relevant codebase files or external documentation. It saves its markdown notes in the notes folder, where all future subagents can read them. This lets **implementer subagents** focus on implementation rather than exploration.

4. Create the integration branch, cut from `origin/master`, in its own worktree, `.worktrees/<slug>-int`, and keep it local until step 9 pushes it. Mergers merge and check there; the main checkout stays on `dev`.

5. Use a fresh **implementer subagent** for each ticket, each in its own worktree on its own branch, briefed with [`implementer-brief.md`](implementer-brief.md) (fill in its inputs; add only what is specific to the ticket). Each implementer subagent:
   - confirms its worktree is based on the integration branch before starting, and resets onto it if not;
   - calls the Skill tool with `tdd` to build the ticket;
   - merges the integration branch tip into its own branch before reporting done

6. Once an **implementer subagent** completes, merge its work to the integration branch with a **merger subagent** briefed with [`merger-brief.md`](merger-brief.md). After each merge, add the merger's plan choices from `{notes}/reviews.md` to `{plan}` on `dev`. Before each merge, `git fetch origin`. When `origin/master` has moved since the integration branch last merged it (another spec landed), merge it in first, run `npm run check`, and dispatch a fresh review subagent briefed with [`drift-review.md`](drift-review.md). Its **fix now** findings go to one implementer subagent, merged before the next ticket; its **judgement** findings go to the user. Record the merged master sha in `run-state.md`. After the last contract ticket merges, call the Skill tool with `code-review` on the contract diff only (Spec axis, focused on money paths) before feature tickets build on it.

7. If this changes the **frontier** of available tickets, kick off more **implementer subagents** to work on the new tickets. This allows for maximum concurrency.

8. Once all tickets are complete, call the Skill tool with `code-review` on the integration branch. Fix all issues raised by the code review in a single fresh **implementer subagent**. Give each "not checked" line of its reports a named checker (a worker or the lead, not the owner), or mark it `[leave]` with the reason; done when no line is without one, before step 9.

9. Right before the PR, fetch and merge `origin/master` into the integration branch and re-run `npm run check`. When that merge brought in new master commits, run the step 6 drift review first. Then push it and open the PR targeting `master` without waiting for owner approval (never push to `master`; the owner or PR Merger merges, under the rule in `AGENTS.md`), with the code review's reports and the texts in `{notes}/non-spec-texts.md` in it, and resolve each ticket the way the issue tracker closes work. Without PRs, report the integration branch.

10. Add every open **follow-up** as a checklist section in the spec issue body. The follow-ups are the `OPEN:` lines in the notes folder's `reviews.md`, plus any code-review finding the fix pass left. The PR says "Part of #N". Reopen the spec issue if it is closed, and label it `needs-triage` only. Done when every follow-up is a checklist line.

11. Clean up all **implementer subagent** worktrees, and stop any dev server a subagent left running. Quote every path, since repo paths may hold spaces:

    ```bash
    git worktree list --porcelain | while IFS= read -r line; do
      case "$line" in "worktree "*/.worktrees/*)
        wt="${line#worktree }"
        git worktree remove "$wt" 2>/dev/null && continue
        # Fails on a stat-only change (line endings). Force only when nothing real is left.
        if git -C "$wt" diff --quiet && [ -z "$(git -C "$wt" ls-files --others --exclude-standard)" ]; then
          git worktree remove --force "$wt"
        else
          echo "KEEP $wt: real changes, look before removing"
        fi ;;
      esac
    done
    git branch --merged "<integration-branch>" --format='%(refname:short)' | grep '^task/' | while IFS= read -r b; do git branch -D "$b"; done
    git worktree prune
    ```

    Only `task/` branches already merged into the integration branch are deleted; `-D` is needed because `-d` compares with `dev`.
