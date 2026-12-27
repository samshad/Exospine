# Gates (reference for the overseer)

One section per step of `docs/DELIVERY.md` §6. A **gate** is the list of things that must be true before the owner starts the next step. Each line is one check; give each one a result with evidence. `#N` is the spec issue, `<code>` its roadmap code (for example `m3.0`), `{branch}` its `spec/<code>-<slug>` branch, `{notes}` the worker's notes folder `.tmp/<spec-slug>/`.

Each gate names the rule file that owns its rules. Read that file for the rule's wording; this file only lists what to look at.

## Which phase is it

Read the evidence top to bottom; the phase is the first row whose evidence is missing.

| Step | Phase | Evidence that it is finished |
| --- | --- | --- |
| 1 | Grilling | The worker declared the frontier empty and the owner confirmed it (your log) |
| 2 | Spec | `#N` carries `ready-for-agent`, not `spec-seed`, and its body follows the `to-spec` template |
| 3 | Build plan | `docs/specs/<code>-build-plan.md` exists on `dev` |
| 4 | Tickets | `#N` has sub-issues with blocking links |
| 5 | Implement | Every sub-issue's work is merged into `{branch}`; `{notes}/run-state.md` shows no open ticket |
| 6 | Retro | Retro proposals were presented and the owner answered each |
| 7 | Pull request | A pull request from `{branch}` into `master` is open; then merged by the owner or PR Merger |

## 1. Grilling

Rules: `.agents/skills/grilling/SKILL.md`, `.agents/skills/domain-modeling/SKILL.md`, `docs/DELIVERY.md` §6.

During: use "Question rounds" in `SKILL.md` on every round.

Gate, before `/to-spec`:

- Every "To settle" item in the seed has a decision in your log.
- Every roadmap dependency holds: each seed that `#N` is blocked by is closed.
- Each decision that is hard to reverse, surprising, or overrides a `docs/srs/` default has an ADR drafted, and the draft says what your log says.
- Each new domain term has its `GLOSSARY.md` words drafted, and no decision uses a term against its glossary meaning.

## 2. Spec

Rules: `.agents/skills/to-spec/SKILL.md`, `docs/agents/issue-tracker.md`.

- The spec was published onto `#N` itself, with `ready-for-agent` and without `spec-seed`.
- Every decision in your log appears in the spec with the same meaning. List each one that is missing, weakened or changed.
- Every item of the seed's "In scope" has a user story; nothing from "Not in scope" has one. Read the seed from the issue's edit history or your log.
- Every behaviour has a story for its empty, error and edge states.
- The spec names its lane and stays inside that lane's folders (`docs/DELIVERY.md` §1).
- Each place the spec differs from `docs/srs/` traces to a decision in your log.
- The testing seams are among the three in `docs/DELIVERY.md` §8.
- Walk each story as a real person logging a receipt, matching a statement or filing tax would meet it. A flow that adds a step with no benefit is a finding.

## 3. Build plan

Rules: `.agents/skills/implement-spec/write-plan.md`, `.agents/skills/implement-spec/plan-check.md`, `docs/DELIVERY.md` §2 to §5.

- Every user story and acceptance criterion in `#N` maps to a plan ticket. List the unmapped ones.
- The plan leaves no design choice open: search it for "TBD", "or", "either", "decide", "later", "as needed", and read each hit.
- Ticket 1 is the contract ticket and holds everything outside the spec's own feature folder; every later ticket touches only that folder and `src/app/` for routes.
- Each helper, query or shared block the plan adds is absent from the contract map and from `src/domain/`, `src/db/`, `src/shared/`, `src/components/domain/`. Search for each by name and by purpose.
- Migration ids fall inside the spec's block in the roadmap; each migration touches only the spec's own tables and creates them complete.
- Shared index files get one appended line each (`docs/DELIVERY.md` §4).
- Every symbol the plan says already exists does exist with the shape the plan uses. Open at least each one in the contract ticket.
- Every user-facing string in the plan has a source line in `#N` or `docs/srs/`, or is recorded in the plan as an owner decision.
- When the worker reports a plan check: `{notes}/plan-check.md` exists, each **fix** finding is corrected in the plan, and each **owner** finding was put to the owner (it is in your log).

## 4. Tickets

Rules: `.agents/skills/to-tickets/SKILL.md`, `docs/DELIVERY.md` §2.

- The tickets are sub-issues of `#N`, each labelled `ready-for-agent`; `#N` itself is unchanged.
- Plan tickets and sub-issues match one to one, and each sub-issue points at its plan section.
- Ticket 1 is the contract ticket; every other ticket is blocked by it through a native blocking link. The blocking links follow the plan's order.
- Every acceptance criterion in `#N` appears in exactly one ticket.
- Each ticket is a vertical slice that can be shown working on its own, and small enough for one fresh session.

## 5. Implement

Rules: `.agents/skills/implement-spec/SKILL.md` and its briefs, `AGENTS.md`, `docs/agents/orchestration.md`, `docs/ARCHITECTURE.md` §8.

On each progress report:

- `{notes}/run-state.md` exists and matches `git log {branch}`: every ticket it calls merged has a `Merge <key>` commit, made with `--no-ff`.
- The plan check finished before the first implementer commit.
- Each merged ticket has a verdict in `{notes}/reviews.md`; each `OPEN:` line there is still open or marked resolved by a named ticket.
- `master` equals `origin/master`, and no ticket branch was merged anywhere but `{branch}`.
- For each merge since your last check, read `git diff <merge>^1 <merge> --stat`: the files sit inside what the plan gives that ticket, and a feature ticket leaves the locked areas alone (`AGENTS.md` rule 2).
- In the same diffs, search for `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `: any`, `as any`, `.skip(`, `.only(`, `.todo(` and deleted test files. Each hit is a finding.
- Each "weakens a check" change ("Drift" in `SKILL.md`) is raised as an owner call.
- Every commit carries the three co-author trailers from `AGENTS.md`.
- A question the worker raises mid-run goes through "Question rounds".

On the done claim, also:

- In the worktree of `{branch}`, clean, run `npm run check` yourself and report the result. If that worktree is busy or on another branch, report it as not checked.
- Every sub-issue's acceptance criteria each have a test; name the test file for each, or list the criterion as uncovered.
- The code review ran on `{branch}` (`.agents/skills/code-review/SKILL.md`) and each of its findings is fixed or listed as a follow-up.

## 6. Retro

Rules: `.agents/skills/retro/SKILL.md`.

- Each proposal names the file it changes and the mistake in this run that it would have prevented. Find that mistake in `{notes}/reviews.md`, the plan check or your log.
- A mistake with a fixed pattern gets an automated check, not a written rule.
- Each finding in your log that came back more than once has a proposal, or you add one to "Your calls".
- Every proposal is an owner call: it changes the rules later runs are held to.

## 7. Pull request

Rules: `.agents/skills/implement-spec/SKILL.md` steps 9 to 11, `.agents/skills/pr/SKILL.md`, `docs/DELIVERY.md` §8.

- The pull request goes from `{branch}` into `master`, says "Part of #N", and includes the code review's reports and the texts with no source.
- `origin/master` is merged into `{branch}`: `git merge-base --is-ancestor origin/master origin/{branch}`.
- CI on the pull request is green (`gh pr checks`).
- Every `OPEN:` line in `{notes}/reviews.md` and every code-review finding left unfixed is a checklist line in `#N`.
- Every line of "Done means" (`docs/DELIVERY.md` §8) holds; go through them one by one; the line on `dev` docs is checked after the merge.
- `git diff origin/master...origin/{branch} --stat` holds nothing outside the spec's lane and its contract, and none of the `dev` files.
- `git diff origin/master...origin/{branch} -- docs/srs` is empty.
- After the merge: the worktrees under `.worktrees/` and the merged branches are gone, and local `master` equals `origin/master`.
