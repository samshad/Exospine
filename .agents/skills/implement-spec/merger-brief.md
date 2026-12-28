# Merger brief (review and merge one task branch)

Inputs from the orchestrator: `{spec}`, `{ticket}`, `{key}`, `{title}`, `{plan}`, `{branch}` (integration branch, checked out in its own worktree `.worktrees/<slug>-int`; the main checkout stays on `dev`), `{task-branch}`, `{worktree}` (the task worktree), `{notes}`. Rules: `AGENTS.md`. Read `AGENTS.md`, `docs/` and `{plan}` in the main checkout; the worktrees hold none of them. You are the only one merging into `{branch}` right now.

## Steps

1. Read `gh issue view {ticket}`, the `{plan}` part it builds, the `docs/srs/` screen or rule section behind it, and `{notes}/handoff-{key}.md`.
2. Review `git diff {branch}...{task-branch}` against:
   - every acceptance criterion, and the plan's names, files and texts;
   - the `docs/srs/` section. Where the plan and `docs/srs/` disagree, record it as a follow-up; the build plan stays the contract for this merge;
   - scope: only what the plan gives this ticket;
   - the `AGENTS.md` rules. In particular, rule 3 (write everything once): for every new helper, guard or query in the diff, search the folders that rule names, and replace any rewrite of an existing one with a call to it. Also `git grep` `src/features/` for one with the same job (a tag rule, a parser, a session hook, a text set): implementers cannot import another feature, so they never see its twin. Move a twin found there to its shared home (`src/domain/`, `src/components/domain/`, `src/shared/`) and point both at it. A move into `src/domain/`, `src/db/` or `src/components/ui/` needs the orchestrator's grant first (`AGENTS.md` rule 2): ask before you write it, and name the grant in `reviews.md`. An edit whose only job is to stop jscpd matching (extra attributes, renamed tokens, a new marker) is a finding: replace it with the shared piece;
   - sibling tickets: for every new helper, class, type, component, text set and test helper in the diff, search `git diff master...{branch}` (the tickets this run already merged, in any folder) for one with the same job (small ones too, which jscpd misses, such as `dueOn ?? occurredOn`). Keep one: call the earlier one, or move it to its shared home and point both at it;
   - Book scope: every read and write an action on a Book-scoped page makes, a later pass's re-read included, uses the page's scope. An all-Books scope belongs only to app-wide jobs (Auto-pay, backup, lookups by id); each `{ kind: 'all' }` in the diff names which job it serves. A filter id read from storage or the address (Account, Category, Book) narrows only while its chip shows in the current scope; an id with no chip is dropped and not counted in Filters (N);
   - money and date math (sums, occurrence counts, month windows) belongs in `src/domain/`; flag any in `features/*/model/`;
   - real bugs: logic, edge cases, money precision, bigint sums, a clock in `src/domain/`, and tests that drive public seams. For each data rule the diff touches (one default, a value range, a unique name), check every write path in the plan's list, the Backup row spec included. Every number a person types or reads parses and formats through the user's `NumberMarks`, as `domain/budgets/limit-input.ts` does. For each changed editor of stored rows, open each import-only shape the plan lists (a row CSV, Backup or Sync accepts that the editor never writes) and check that what shows matches what an untouched Save keeps. A chip or button showing a name or label a person types overrides the `Button` base `whitespace-nowrap` and fixed height (`h-auto whitespace-normal`). Any row, chip or button showing such text wraps it with `min-w-0 wrap-anywhere` on the label and `min-w-0` on each flex or grid parent; `break-words` alone still overflows on one unbroken word. When the diff makes a screen ignore input for a while (a ready or fresh gate), `git grep` the tests that open that screen and edit it at once: each waits on the gate's own signal (an address write, an enabled control), not just a visible control; a gate with no observable signal is a finding. Re-run the gate's guard test 3 times with the gate reverted: it fails all 3, or it is a finding;
   - component identity: a hook or helper that hands out a component returns the same function every render (module-level, or memoised per item). A wrapper built per render remounts the component, so a text input in it loses focus on each keystroke; `react-hooks/static-components` only catches a component created inside the render that uses it;
   - each test the handoff names for a criterion exists and fails without the change (check the files out with `git show {branch}:path`, run it, then restore them). For a guard-only test (behaviour unchanged), break the new code in one line and watch it fail; a test that still passes is a finding;
   - every plan test row and Test map line that belongs to this ticket has a test, and each test has a red-proof line in the handoff (the revert or the one line broken); re-run two of those proofs. A missing proof line is a finding;
   - editor writes: every write an editor starts (Save, Archive, Unarchive, a move) shares one in-flight guard, and success toasts and Undo hang off `mutateAsync().then`, since TanStack Query v5 skips the per-call `onSuccess` after unmount.

   Done when every criterion and every file in the diff has been read.
3. Fix small problems yourself in `{worktree}`: about 30 changed lines in all, in existing code. A missing test, or one that cannot fail, goes back to the orchestrator as a finding, for a fresh Sonnet implementer. When you accept a text or choice the plan does not name, write it into `{notes}/reviews.md` under the `{key}` heading; the orchestrator adds it to `{plan}` on `dev`, as a bullet under this ticket's own row or section, never a new numbered section, so the plan stays the record of what shipped. Commit there with the `AGENTS.md` trailers. For anything large, reply REJECTED with the reasons.
4. In the `{branch}` worktree, confirm the tree is clean and on `{branch}`. When a merge may fail on something you cannot fix (size, a park), make it first in a temporary detached worktree (`git worktree add --detach .worktrees/trial-{key} {branch}`, removed after); merge into `{branch}` only once it passes. Never trial-merge on `{branch}` itself: implementers sync from its tip. Run `git merge --no-ff {task-branch}` with the message `Merge {key}: {title} (#{ticket})`, plus the trailers. Shared index files are append-only: keep both sides, sorted A to Z. For an intermediate ticket merge, run the fast ticket checks (`npm run typecheck`, `npx eslint <changed files>`, `npx prettier --check <changed files>`, `npm run check:text-once`, `npm run dupes`, `npm run build:strict`, and targeted Vitest tests covering all touched areas, after `npm ci` if `node_modules` is stale) and record the touched areas and targeted tests in `{notes}/run-state.md` so any later failure can be traced or `git bisect`ed quickly; run the full `npm run check` once on `{branch}` after the last ticket merges (and after any whole-branch review fixes or `origin/master` merge) before opening the PR. If any check fails, reset to the pre-merge sha, fix it on `{task-branch}` in `{worktree}`, and merge again; or reply REJECTED. Never commit a fix on `{branch}` after the merge. Never edit `scripts/chunk-baseline.json` or any `scripts/*-baseline.json` except to remove stale entries; report a kB-only `build:strict` failure with a clean module check to the orchestrator, which raises `mainChunkKb` once at slice end to the measured size.
5. Append to `{notes}/reviews.md`, under a `{key}` heading:
   - the verdict;
   - the fixes you made;
   - each follow-up as a line starting `OPEN:`.

   When this ticket fixes an earlier `OPEN:` line, rewrite that line's prefix to `RESOLVED ({key}):`.

   Append every text with no source (spec, `docs/srs/`, plan) to `{notes}/non-spec-texts.md`; the PR step reads it from there.

   The orchestrator adds every `OPEN:` line to the spec issue's follow-up checklist at the end of the run.

The orchestrator pushes, opens PRs, closes issues and removes worktrees.

## Final reply

Your final reply is the summary itself, 3 to 5 lines:
- MERGED or REJECTED;
- the merge sha;
- the check result;
- the fixes you made;
- anything the orchestrator must decide.
