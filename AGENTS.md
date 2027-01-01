# Exospine — Agent Rules

Behavioural rules for any agent or sub-agent working in this repo. System
design lives elsewhere; read it before writing code. All workflow caps,
profiles, context limits, retries, Away Mode flags, and model routing live in
one central file: [`.agents/workflow.config.json`](.agents/workflow.config.json).

## Read first

- [`.agents/workflow.config.json`](.agents/workflow.config.json): single source
  of truth for concurrency profiles (`normal` / `low-cpu`), context limits,
  watchdog timers, Away Mode, and Claude/Gemini model + effort routing.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): layers, patterns, directory
  map and the non-negotiable domain invariants.
- [`docs/DELIVERY.md`](docs/DELIVERY.md): 5-Lead ownership, the contract-first
  rule and the step-by-step build workflow.
- [`docs/ROADMAP.md`](docs/ROADMAP.md): milestones, specs, their seed issues
  and the contract map (the single home of every shared rule, table and UI
  block). Check it before writing anything reusable.
- `docs/srs/`: product, domain and UI specs. **Read-only. Never edit, move or
  reformat anything inside it.** Every "Default" answer there is final unless
  your ticket overrides it; do not stop to ask about a question that already
  has a default.
- Write all code for this repo; never paste code from another project.

## HARD RULE — Workflow Governance Lock (Owner + Boss Man ONLY)

Only the **Owner** and **Boss Man** (executing explicit Owner direction) may
edit, create, rename, move, or delete any file in these protected paths:

- `AGENTS.md`, `CLAUDE.md`, `skills-lock.json`
- `.agents/**` (`.agents/workflow.config.json`, `.agents/skills/**`, `.agents/agents/**`)
- `.claude/**` (`.claude/settings.json`, `.claude/hooks/**`)
- `docs/DELIVERY.md`, `docs/agents/**`, `docs/release-checklist.md`
- `scripts/check-app-only.mjs`, `scripts/check-app-only.test.mjs`,
  `scripts/check-trailers.mjs`, `scripts/check-trailers.test.mjs`,
  `scripts/check-domain-contract-map.mjs`, `scripts/contract-map-homes.mjs`,
  `scripts/contract-map-shared.mjs`, `scripts/contract-map-baseline.json`,
  `scripts/contract-map.test.mjs`, `scripts/worktree.ps1`,
  `scripts/*-hook*.test.mjs`

Every Specialized Lead and every Worker is **strictly read-only** on all
protected paths. Proposals from `/retro` or escalations are submitted in
writing to Boss Man. The shared guard in `.agents/guard/` refuses such changes in
Claude Code and Antigravity CLI, and again in Git at every commit and push;
never skip or switch off these hooks. They are defense-in-depth: on all
platforms, `lead-release-security` and Boss Man still audit `git diff` on every
branch/PR and reject any unauthorized change to protected paths.

## 3-Tier Hierarchy & Strict Tree

- **Tier 1 — Boss Man (`/bossman`, Depth 0):** talks directly to the Owner;
  spawns **only** Tier 2 Specialized Leads; never edits `src/` or reads raw
  implementation diffs unless resolving an escalation.
- **Tier 2 — 5 Specialized Leads (Depth 1):** `lead-architect`,
  `lead-core-data`, `lead-frontend-ux`, `lead-qa-verification` (100% blind),
  and `lead-release-security`. Zero folder overlap. Spawn **only** Tier 3 leaf
  Workers; never spawn other Leads or command peer Leads directly (all
  cross-Lead handoffs route through Boss Man).
- **Tier 3 — 5 Leaf Workers (Depth 2):** `explorer`, `implementer` (writes and
  runs **zero tests**), `test-writer` (100% blind), `browser-walker` (100%
  blind), and `specialist` (strictly read-only; never merges). Workers never
  spawn subagents.

See [`docs/agents/orchestration.md`](docs/agents/orchestration.md) for live
config reloading, model routing, context caps, and Orca handoff hygiene.

## Real-world product lens

Every design, spec and implementation choice must reflect how real people
handle money day to day. Optimise for comfort, clarity and real-world financial
workflows (logging receipts, matching bank statements, separating Home and
Business, organizing records for tax), never theoretical or fantasy
abstractions. During grilling and reviews, challenge any flow that adds
friction or feels unnatural in real life.

## Working-directory boundary

- Never read or write project files outside this repository. The agent's own
  memory and scratch folders are the exception.
- Temporary files go in `.tmp/` (git-ignored). Do not leave scratch files
  anywhere else in the repo.
- Edit files with the Edit and Write tools; put any script or message body in a
  `.tmp/` file and pass the file; delete one plain absolute path per command.
  Shell text Claude Code cannot parse waits for a person's approval, and the
  `no-stuck-prompts` hook refuses it.

## Scope of changes

Aim for small, focused changes by default so slices and PRs stay easy to review.
Prioritize engineering quality over diff size: never force a band-aid patch when
a broader fix is clearly better. Do not hunt for unrelated refactors; only
expand scope or push back when you directly hit an obvious structural problem
during the task.

- **Go small:** Use a localized fix or addition when it solves the problem
  cleanly without adding technical debt or duplicating shared logic.
- **Go big:** Propose a rewrite, shared module/Core slice, or meaningful cleanup
  when a localized fix would clearly degrade maintainability. Get **Owner**
  approval before starting unapproved broad work (or **Boss Man** approval when
  within delegated Away Mode bounds and clear of Hard Red Lines). **Leads and
  Workers** treat delegated tickets as authorized, stay within their assigned
  scope, and escalate out-of-scope structural fixes up the tree instead of
  starting them unilaterally.
- **Precedence:** This section overrides any rule, skill, or default that forces
  small changes at the expense of engineering quality. It never overrides safety
  rules, Hard Red Lines, git/approval guardrails, protected workflow paths,
  `docs/srs/`, Lead folder ownership, or blind-QA boundaries. If the Owner or
  Boss Man acknowledges the trade-off and still confirms a narrow fix, implement
  it.

## Worker rules

1. **Stay in scope.** Create or change only files inside the paths your ticket
   and Lead role allow. Do not touch unrelated files or reformat untouched code.
   Work only in your assigned worktree (see the Git workflow below).
2. **Locked areas.** Respect Lead ownership (`docs/DELIVERY.md` §1). Implementers
   never write, edit, or run tests (`**/__tests__/`, `*.test.ts(x)`, `src/test/`,
   `e2e/`). If a missing domain helper or database query blocks Frontend, stop
   and escalate to Boss Man.
3. **Write everything once.** Before writing any formatter, parser, validator
   or guard, message, calculation or database query, search `src/domain/`,
   `src/shared/`, `src/components/domain/` and `src/db/` (or query
   `spannercg_explore` with `repo: "exospine"`) and call what exists. Business
   rules live once, in `src/domain/`; each query or write lives once, in one
   `src/db/repositories/` function. If the existing one almost fits, extend it;
   never copy it.
4. **Keep changes modular.** Split by Container (`hooks/`), ViewModel (`model/`)
   and View (`components/`). Mechanical guardrails (250-line cap, no
   `any`/`@ts-ignore`/`eslint-disable`, layer/cross-feature boundaries) are
   enforced by `npm run check` (`docs/ARCHITECTURE.md` §8).

## Verification gate

### Builders (`lead-core-data`, `lead-frontend-ux`, `implementer`)

Builders write and run **zero tests**. On each task branch and intermediate
merge into `spec/<slug>`, run the fast static gate:

- `npm run typecheck`
- `npx eslint <changed files>`
- `npx prettier --check <changed files>`
- `npm run check:text-once`
- `npm run check:sql` (when SQL changed)
- `npm run dupes`
- `npm run build:strict`

**Test-file-only `tsc` handoff:** when an intentional spec signature change
causes `npm run typecheck` to fail **strictly inside test files** with **zero
errors in non-test `src/` files**, the Implementer does not edit test files. It
records the exact test-file `tsc` errors; its Lead merges the branch to
`spec/<slug>` and reports those breaks to Boss Man so `lead-qa-verification`
updates them blindly against the spec/public types.

### Blind QA & Release (`lead-qa-verification`, `lead-release-security`)

Before opening a pull request (and after any `origin/master` merge or review
fix), run the full gate in the code worktree and confirm zero errors and zero
warnings:

```bash
npm run check
```

If it fails, fix the cause. Never report success on a failing gate. Never run
`npm run check`, `npm run format`, or `npm run lint:fix` in the main checkout
on `dev`: there Prettier and ESLint would also read docs and skills.

### Checks that run on `dev` (main checkout)

- `node scripts/check-trailers.mjs .worktrees/<slug>`: co-author lines of a
  code branch once committed (without a path, checks `dev`). CI does not check
  them. Also inspect `git log --format='%h %(trailers:key=Co-authored-by,valueonly,separator=%x2C)' origin/master..HEAD`
  to confirm zero empty-trailer agent commits.
- `node scripts/check-domain-contract-map.mjs`: contract map in
  `docs/ROADMAP.md` against `src/`. Run after each `origin/master` merge into
  `dev` and when `docs/ROADMAP.md` or `scripts/contract-map-*` changed.
- `node --test scripts/context-size-hook.test.mjs` and
  `node --test .claude/hooks/protect-workflow-files.test.mjs` (plus any other
  changed `dev` script/hook tests).

Exception on `dev`: a change to docs, rules or skills runs only
`npx prettier --check <changed files>` (never for `docs/srs/`, `.agents/` or
`.claude/hooks/`), plus the contract map check and hook/script tests as above,
and, once committed, the trailer check.

Exception on a code branch: when every changed file is Markdown or a workflow
YAML file, run only `npx prettier --check <changed files>`, a YAML parse for a
workflow file, and, once committed, the trailer check.

Version-only exception: when a pull request changes only the app version in
`package.json` and `package-lock.json`, its new sample under
`src/db/__tests__/fixtures/format-1/` and Markdown docs, run only
`npx vitest run src/db/__tests__/format-1-fixtures.test.ts`,
`npx prettier --check` on the changed JSON and Markdown files, and the trailer
check. CI runs the full gate before the merge.

## Two branches: `master` and `dev`

- `master` holds only the app, and it goes live. `dev` is `master` plus the
  docs, rules and skills: `docs/`, `GLOSSARY.md`, `AGENTS.md`, `CLAUDE.md`,
  `.agents/`, `.claude/`, `skills-lock.json` and their scripts and tests in
  `scripts/`. `dev` only adds files; it never changes a file that `master` has.
- The main checkout stands on `dev`. Start every session there: a worktree from
  `master` holds no rules, hooks or skills of its own. Work on code in its
  worktree, and read the docs in the main checkout.
- **Code** goes through a `spec/<slug>` branch and a Pull Request to `master`.
  It holds none of the `dev` files (`scripts/check-app-only.mjs`).
- **Docs, ADRs, the glossary, the contract map, rules and skills** are a commit
  on `dev`, made in the main checkout and pushed without a Pull Request (Boss
  Man and `lead-architect` — within its allowed doc paths — may commit and push
  to `dev`). Never merge `dev` into `master`, and never open a Pull Request
  from it.
- After every merge to `master`: `lead-release-security` merges `origin/master`
  into `dev` with the co-author lines and runs the contract map check; then
  `lead-architect` lands the drafted ADRs, glossary terms, and contract map
  rows and pushes `dev`.
- Everything on `dev` is public. Never commit secrets, private data or local
  settings.

## Git, worktree and PR workflow

- `master` is the default branch. Never commit directly to `master`.
- All worktrees live inside `.worktrees/` (git-ignored). On Windows, use
  [`docs/agents/worktrees.md`](docs/agents/worktrees.md) for `node_modules`
  junction setup, teardown, and sandbox handling.
- For every spec or milestone slice:
  1. Cut `spec/<slug>` from `origin/master` in `.worktrees/<slug>-int`.
  2. Every writing Worker (`implementer`, `test-writer`) runs in its own
     worktree `.worktrees/<task-slug>` branched from `spec/<slug>`. Read-only
     Workers (`explorer`, `browser-walker`, `specialist`) share the target
     worktree without editing it.
  3. After a read-only `specialist` returns `PASS`, the owning writing Lead
     trial-merges in a detached worktree, merges `--no-ff` into `spec/<slug>`,
     and removes the task worktree.
  4. `lead-release-security` completes the pre-PR release gate, pushes
     `spec/<slug>`, and opens a Pull Request targeting `master`. Neither Leads
     nor Workers merge into `master`.
- **Who merges PRs into `master`:**
  - **Default Mode (Owner Present):** Only the Owner or OpenBot "PR Merger"
    merges PRs into `master`. PR Merger merges only when Code Reviewer and
    Security Reviewer both passed the PR's newest commit, CI passed on that
    commit, and the branch contains current `origin/master` (never a draft or a
    PR saying to wait).
  - **Away / Overnight Mode (Explicitly activated by Owner):** When OpenBot
    reports reviews & CI are 100% green but PR Merger cannot merge
    (owner-only), Boss Man may clear non-major blockers and merge via
    `gh pr merge` **only if zero Hard Red Lines trigger**.
  - **Unbreakable Hard Red Lines (ALWAYS wait for Owner, even in Away Mode,
    unless that exact PR number is in `awayMode.preApprovedPrs`):**
    1. Deleting or rewriting users' saved financial data, or breaking Backup
       format v1.
    2. Sending user data to a new server / outside service, or changing sign-in
       or secrets.
    3. Merging any PR with failed/missing CI or failed/missing Code/Security
       Review on the newest commit, or weakening CI/lint/tests.
    4. Changing merge permissions or repository security policies.
- An `ASK OWNER` from a reviewer leaves that PR to the Owner until Boss Man
  clears a non-major question with a PR comment starting `"BOSS MAN OVERRIDE"`
  stating the question, decision, and evidence (both reviewers must still pass
  the newest commit). In doubt, it is major.

## Replies

Write to the Owner in short, plain, simple words: the result first, then the
one decision needed, with an example when options differ. Leads and Workers
save long reports and PR text to `.tmp/` files.

## Commit co-authors

Every commit made by an agent ends with these co-author trailers (after a blank
line):

```text
Co-authored-by: Gemini Code Assist <gemini-code-assist[bot]@users.noreply.github.com>
Co-authored-by: Antigravity for GitHub <334007313+antigravity-for-github[bot]@users.noreply.github.com>
Co-authored-by: Claude <noreply@anthropic.com>
```

These three lines only: no model-named trailer and no "Generated with" line in
commits or pull requests. `.claude/settings.json` sets Claude Code's commit
attribution to exactly these three lines and turns off its PR attribution.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues for `samshad/Exospine` (use the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` at the repo root and ADRs in `docs/adr/`. See `docs/agents/domain.md`.
