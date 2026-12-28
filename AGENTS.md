# Exospine — Agent Rules

Behavioural rules for any agent or sub-agent working in this repo. System
design lives elsewhere; read it before writing code.

## Read first

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): layers, patterns, directory
  map and the non-negotiable domain invariants.
- [`docs/DELIVERY.md`](docs/DELIVERY.md): lanes, folder ownership, the
  contract-first rule and the step-by-step build workflow.
- [`docs/ROADMAP.md`](docs/ROADMAP.md): milestones, specs, their seed issues
  and the contract map (the single home of every shared rule, table and UI
  block). Check it before writing anything reusable.
- `docs/srs/`: product, domain and UI specs. **Read-only. Never edit, move or
  reformat anything inside it.** Every "Default" answer there is final unless
  your ticket overrides it; do not stop to ask about a question that already
  has a default.
- Write all code for this repo; never paste code from another project.

## Real-world product lens

Every design, spec and implementation choice must reflect how real people
handle money day to day. Optimise for comfort, clarity and real-world financial
workflows (logging receipts, matching bank statements, separating Home and
Business, filing tax), never theoretical or fantasy abstractions. During
grilling and reviews, challenge any flow that adds friction or feels unnatural
in real life.

## Working-directory boundary

- Never read or write project files outside this repository. The agent's own
  memory and scratch folders are the exception.
- Temporary files go in `.tmp/` (git-ignored). Do not leave scratch files
  anywhere else in the repo.
- Edit files with the Edit and Write tools; put any script or message body in a
  `.tmp/` file and pass the file; delete one plain absolute path per command.
  Shell text Claude Code cannot parse waits for a person's approval, and the
  `no-stuck-prompts` hook refuses it.

## Sub-agent rules

1. **Stay in scope.** Create or change only files inside the paths your ticket
   allows. Do not touch unrelated files or reformat untouched code. Work only
   in your assigned worktree (see the Git workflow below).
2. **Locked areas.** Unless your ticket grants it, do not modify `src/domain/`,
   `src/db/`, `src/components/ui/`, `package.json` or config files. If you
   need a missing domain helper or database query, stop and report it.
3. **Write everything once.** Before writing any formatter, parser, validator
   or guard, message, calculation or database query, search `src/domain/`,
   `src/shared/`, `src/components/domain/` and `src/db/` and call what exists.
   Business rules live once, in `src/domain/`; each query or write lives once,
   in one `src/db/repositories/` function. If the existing one almost fits,
   extend it; never copy it.
4. **Keep changes modular.** Split by Container (`hooks/`), ViewModel (`model/`) and View (`components/`). Mechanical guardrails (250-line cap, no `any`/`@ts-ignore`/`eslint-disable`, layer/cross-feature boundaries) are enforced by `npm run check` (`docs/ARCHITECTURE.md` §8).

## Verification gate

Before reporting any task as done, run this and make sure it passes with zero
errors and zero warnings:

```bash
npm run check
```

If it fails, fix the cause. Never report success on a failing gate.

Run it in a code worktree, never in the main checkout: there Prettier and ESLint
would also read the docs and skills. For the same reason never run
`npm run format` or `npm run lint:fix` in the main checkout.

Two checks live only on `dev`, so `npm run check` does not run them. Run them from
the main checkout:

- `node scripts/check-trailers.mjs .worktrees/<slug>`: the co-author lines of a code
  branch, once committed. Without a path it checks `dev` itself. CI does not check them.
- `node scripts/check-domain-contract-map.mjs`: the contract map in `docs/ROADMAP.md`
  against `src/`. Run it after each merge of `origin/master` into `dev` and when
  `docs/ROADMAP.md` or `scripts/contract-map-*` changed.

Exception on `dev`: a change to docs, rules or skills runs only
`npx prettier --check <changed files>` (never for `docs/srs/`, `.agents/` or
`.claude/hooks/`), plus the contract map check as above, `node --test <test file>`
when a script or hook that `dev` adds changed, and, once committed, the trailer check.

Exception on a code branch: when every changed file is Markdown or a workflow YAML
file, run only `npx prettier --check <changed files>`, a YAML parse for a workflow
file, and, once committed, the trailer check. Anything under `src/`
or `scripts/`, tests, `package*.json`, config or baselines, and the final check (plus
any `origin/master` merge) before a pull request run the full `npm run check`. Say in
the report which check ran.

Intermediate ticket merge exception (permanent guardrail): when merging an
intermediate ticket into `spec/<slug>`, run all fast checks instead of the full test
suite: `npm run typecheck`, `npx eslint <changed files>`,
`npx prettier --check <changed files>`, `npm run check:text-once`, `npm run dupes`,
`npm run build:strict`, and targeted Vitest tests (`npx vitest related --run` plus
any tests covering the touched areas). Keep `--no-ff` merge commits and record each
ticket's touched areas and targeted tests in `run-state.md` so any later failure can
be traced or `git bisect`ed quickly. Run the full `npm run check` once on
`spec/<slug>` after the last ticket merges (and after any whole-branch review fixes
or `origin/master` merge) before opening the pull request. CI also runs the full gate.

Version-only exception: when a pull request changes only the app version in
`package.json` and `package-lock.json`, its new sample under
`src/db/__tests__/fixtures/format-1/` and Markdown docs, run only
`npx vitest run src/db/__tests__/format-1-fixtures.test.ts`, which writes the sample,
`npx prettier --check` on the changed JSON and Markdown files and, once committed,
the trailer check. CI runs the full gate before the merge.

## Two branches: `master` and `dev`

- `master` holds only the app, and it goes live. `dev` is `master` plus the docs,
  rules and skills: `docs/`, `GLOSSARY.md`, `AGENTS.md`, `CLAUDE.md`, `.agents/`,
  `.claude/`, `skills-lock.json` and their scripts and tests in `scripts/`. `dev`
  only adds files; it never changes a file that `master` has.
- The main checkout stands on `dev`. Start every session there: a worktree from
  `master` holds no rules, hooks or skills of its own. Work on code in its
  worktree, and read the docs in the main checkout.
- **Code** goes through a `spec/<slug>` branch and a Pull Request to `master`
  (see below). It holds none of the `dev` files.
- **Docs, ADRs, the glossary, the contract map, rules and skills** are a commit on
  `dev`, made in the main checkout and pushed without a Pull Request (leads and Boss
  Man may commit and push these directly to `dev`). Never merge `dev` into `master`,
  and never open a Pull Request from it.
- CI refuses a Pull Request to `master` that holds a `dev` file
  (`scripts/check-app-only.mjs`). When you add a script that only `dev` has, add its
  name to the list there, through a Pull Request.
- Specs and build plans go on `dev` before the code. The ADRs, glossary terms and
  contract map lines of a spec go on `dev` right after its code is merged: the
  contract map check fails on a name that `src/` does not have yet. Until then keep
  the words in the spec issue or the build plan.
- After every merge to `master`: merge `origin/master` into `dev` with the
  co-author lines, run the contract map check, add the docs lines of that merge, and
  push `dev`.
- Everything on `dev` is public. Never commit secrets, private data or local settings.

## Git, worktree and PR workflow

- `master` is the default branch. Never commit directly to `master` (except the
  one-time initial bootstrap commit).
- All worktrees live inside `.worktrees/` (git-ignored) so everything stays
  inside the repository working directory. On Windows, use [`docs/agents/worktrees.md`](docs/agents/worktrees.md) for `node_modules` junction setup, teardown, and sandbox handling.
- For every spec or milestone slice:
  1. Create a `spec/<slug>` branch from `origin/master`, in its own worktree
     `.worktrees/<slug>-int`.
  2. Every implementation task, and every subagent that edits files, runs in
     its own Git worktree under `.worktrees/<task-slug>`, branched from
     `spec/<slug>`. Read-only subagents work from the current checkout.
  3. The Reviewer subagent (Opus in Claude Code; Neon in Antigravity CLI)
     reviews each subagent worktree, merges approved work into `spec/<slug>`
     (never directly into `master`), and hands off to the Main Orchestrator.
  4. The Main Orchestrator verifies the handoff, pushes `spec/<slug>`, and
     opens a Pull Request targeting `master`, without waiting for owner
     approval. It never pushes to `master`.
- Small exception: for a very simple, one-step change (a workflow tweak, a
  README line), the Main Orchestrator may make it itself, directly on a
  `spec/<slug>` branch, without a separate task branch or an Opus review. It
  still goes to `master` only through a Pull Request.
- Only the owner or the OpenBot agent "PR Merger" merges PRs into `master`. PR
  Merger may merge only when Code Reviewer and Security Reviewer both passed the
  PR's newest commit, CI passed on that commit, and the branch contains the
  current `origin/master`. It never merges a draft, or a PR whose text says to
  wait. No other agent merges a PR into `master`.
- An ASK OWNER from a reviewer, on any commit, leaves that PR to the owner until
  Boss Man clears it. Boss Man may clear one that is not major: a PR comment that
  starts with "BOSS MAN OVERRIDE" and gives the question, the decision and the
  evidence. Both reviewers then still have to pass the newest commit. In doubt,
  it is major. Always major, so only the owner decides: deleting or rewriting
  users' saved data, a breaking change to the Backup format, sending user data to
  a server or a new outside service, sign-in, secrets, and who may merge. An
  override never replaces a failed CI check, a FIX or an outdated branch: those
  get fixed.
- Once GitHub shows a PR as merged, whoever merged it, remove leftover
  worktrees, delete merged local branches, fast-forward local `master` from
  `origin/master` (`git fetch origin master:master`), and bring `dev` up to date as
  above.

## Orchestrator and subagent model routing

See [`docs/agents/orchestration.md`](docs/agents/orchestration.md) for Claude Code and Antigravity CLI (`agy`) model routing and effort rules.

## Replies

Write to the owner in short, plain, simple words: the result first, then the
one decision needed, with an example when options differ. Subagents and helpers
save long reports and PR text to files.

## Commit co-authors

Every commit made by an agent ends with these co-author trailers (after a blank
line):

```text
Co-authored-by: Gemini Code Assist <gemini-code-assist[bot]@users.noreply.github.com>
Co-authored-by: Antigravity for GitHub <334007313+antigravity-for-github[bot]@users.noreply.github.com>
Co-authored-by: Claude <noreply@anthropic.com>
```

These three lines only: no model-named trailer (such as
`Co-Authored-By: Claude <model>`) and no "Generated with" line in commits or
pull requests. `.claude/settings.json` sets Claude Code's commit attribution
to exactly these three lines and turns off its PR attribution.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues for `samshad/Exospine` (use the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` at the repo root and ADRs in `docs/adr/`. See `docs/agents/domain.md`.
