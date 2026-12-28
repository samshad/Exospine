# Implementer brief

Inputs from the orchestrator: `{spec}` (spec issue), `{ticket}` (ticket issue), `{key}` (short ticket key, such as `07a`), `{plan}` (build plan path), `{branch}` (integration branch), `{worktree}` (your worktree path), `{notes}` (the run's notes folder under `.tmp/`). Rules: `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/DELIVERY.md`. These and `{plan}` are in the main checkout, not in your worktree: read them there, by full path.

## Steps

1. `cd {worktree}`. Confirm `git merge-base --is-ancestor {branch} HEAD`. If that fails and you have no commits yet, `git reset --hard {branch}`. Run `npm ci` if `node_modules` is missing. A file near the 250-line cap gets split before you add to it.
2. Read `gh issue view {ticket}`, the `{plan}` sections it names, and the earlier handoffs and review notes in `{notes}`. Reuse what earlier tickets built. If the ticket and the plan disagree, or the plan names a prop or helper that does not exist, stop and report it with both lines quoted.
3. Call the Skill tool with `tdd` and build the ticket test-first. Editor writes follow **Editor writes** below. Write the test for every plan test-map row of this ticket before the code it covers. Done when every acceptance criterion and every test-map row has a test, and each new test is seen red: with the change reverted, or, for a guard-only test (one that passes either way), with the new code broken in one line; the handoff names the revert or the line per test. Rewrite or drop a test that still passes. A test of a timing window (an edit before a start write lands, a gate) is red 3 runs out of 3, both alone (`-t`) and in its file, with the fix reverted; one that passes either way is a flow check: name it so, and guard the window with a unit test of the hook that drives it directly. To run a test against the old code, check the files out with `git show {branch}:path`, run it, then restore them.
4. Run the ticket checks until they pass with zero errors and zero warnings: `npm run typecheck`, `npx eslint <changed files>`, `npm run check:text-once`, `npm run dupes`, and `npx vitest related --run <changed src files>` (every test that imports them, app flow tests included). When `npm run dupes` finds a clone, move the shared part to its shared home inside your paths, or stop and report the clone with the paths you would need. List each new shared name your ticket exports in your handoff and final reply, for the contract map. The merger runs the fast ticket checks and targeted tests at merge, and the full `npm run check` runs once on `{branch}` before opening the PR. If a check runs in the background, wait for its exit notice. Never send the final reply before it exits.
5. **UI tickets only: walk the flow in Orca's browser.** Load the `orca-cli` skill and read its `references/browser.md`. Drive the page with the top-level commands (`orca tab create`, `orca goto`, `orca snapshot`, `orca click`); `orca browser` only holds `identity`. Create your own tab and drive only that tab, since other tickets walk in parallel. If Orca cannot reach the page, stop and report it. Start the dev server with `run_in_background` on a fresh port and a fresh dev database, and keep its task id. Open `/?seed=demo` for realistic data; for empty-Ledger states (first run, welcome cards), open `/` with no seed on a fresh dev database. Walk every acceptance criterion a person can see, plus every test-only item in an earlier handoff that this ticket now makes reachable, at desktop width and at 320 px, plus the width where each new row first wraps when that is wider. Every name or label a person types (Account, Category, Book, Tax Rate) that a new row or chip shows is walked at its `maxLength` twice: as long spaced words and as one unbroken word. For each dialog that opens from a press and whose button writes, press twice at about 150 ms and at about 300 ms, by mouse at desktop width and by touch at 320 px, on the part of the opening button that the dialog's buttons cover: the dialog stays open and nothing is written. Walk each plan rule for this ticket that names a width, wrap, order or layout, by rule number, against its own words: any visible difference is a FAIL to fix or report, never an observation. Write each result to `{notes}/walk-{key}.md` as soon as you have walked it, so a stopped walk resumes at the next line. Then stop the server by its task id with `TaskStop`. On Windows, vite's node process can outlive `TaskStop`: if `Get-NetTCPConnection -LocalPort <port> -State Listen` still returns a row, `Stop-Process -Id` its `OwningProcess`. Done when the port lists nothing, each layout rule has a PASS or FAIL by number, and each visible criterion and each reachable earlier test-only item is either walked or listed as test-only with the reason.
6. Commit on your task branch. End the message with the co-author trailers from `AGENTS.md`.
7. Merge the current tip of `{branch}` into your branch, resolve conflicts, re-run the step 4 ticket checks, and commit. Sync merges carry the trailers too: commit them with `-m` and the `AGENTS.md` trailers.
8. Write `{notes}/handoff-{key}.md`:
   - what you built and the files you touched;
   - for every visible element, the plan or `docs/srs/` line it builds;
   - anything you added that the plan did not name;
   - each acceptance criterion with the test file and test name that covers it, and per test how it was seen red (the revert, or the one line broken); one "yes" for a whole file does not count;
   - what the browser walk covered, and what stays test-only;
   - open questions.

   Save long check output to `{notes}/check-{key}.log`.

Stay inside your worktree, apart from writing files in `{notes}`. The orchestrator pushes, opens PRs and closes issues.

## Editor writes

Every write an editor starts (Save, Archive, Unarchive, a move) shares one in-flight guard, so they block each other and Cancel / Escape wait for it.
Success toasts and Undo hang off `mutateAsync().then`, because TanStack Query v5 skips the per-call `onSuccess` once the editor unmounts.
A failed write stays quiet, because the save queue retries it.

## Final reply

Your final reply is the summary itself, 3 to 5 lines:
- the branch name;
- the final commit sha;
- the check result;
- what the browser walk covered;
- anything the orchestrator must decide.

The orchestrator sees only this reply, so it carries the real content even when the handoff file has more.
