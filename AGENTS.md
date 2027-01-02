# Exospine — Agent Rules

Each rule stands in one place. Read only what your role needs, when you need it:

- **Boss Man, Sub Boss Man:** the `bossman` or `subbossman` skill.
- **Lead:** `.agents/skills/<lead>/SKILL.md`, then [`docs/agents/orchestration.md`](docs/agents/orchestration.md).
- **Worker:** `.agents/agents/<worker>/agent.md`, then only what the brief lists.
- **Before writing code:** [`docs/CODE-MAP.md`](docs/CODE-MAP.md) (where things are, what to reuse; not for blind QA), then [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). Ownership, pipeline, branches: [`docs/DELIVERY.md`](docs/DELIVERY.md). Specs and contract map: [`docs/ROADMAP.md`](docs/ROADMAP.md).
- **Every cap, limit, retry, timer and model:** [`.agents/workflow.config.json`](.agents/workflow.config.json). Name the setting, never copy its value.
- `docs/srs/` is the product spec: **never edit, move or reformat it.** Its "Default" answers are final unless your ticket overrides them; do not ask again.

## HARD RULE — Workflow Governance Lock

Only the **Owner**, or **Boss Man** on the Owner's explicit word, may edit, create, rename, move or delete:

- `AGENTS.md`, `CLAUDE.md`, `skills-lock.json`, `.agents/**`, `.claude/**`
- `docs/DELIVERY.md`, `docs/agents/**`, `docs/release-checklist.md`
- `scripts/check-app-only*`, `scripts/check-trailers*`, `scripts/check-domain-contract-map.mjs`, `scripts/contract-map*`, `scripts/worktree.ps1`, `scripts/*-hook*.test.mjs`

Everyone else sends a written proposal up to Boss Man. Hooks and Git refuse such changes; never skip or switch them off.

## HARD RULE — Who starts whom

- **Boss Man** (`/bossman`): starts Leads and its own successor; a Sub Boss Man only on the Owner's explicit word.
- **Sub Boss Man** (`/subbossman`): starts only Leads.
- **5 Leads** (`lead-architect`, `lead-core-data`, `lead-frontend-ux`, `lead-qa-verification`, `lead-release-security`): start only Workers.
- **5 Workers** (`explorer`, `implementer`, `test-writer`, `browser-walker`, `specialist`): start nothing, no helper agents either.
- At its context limit, everyone but Boss Man writes down the state, tells whoever started it, and stops; that session starts the next one.
- QA (`lead-qa-verification`, `test-writer`, `browser-walker`) is blind to the code; `specialist` and `explorer` are read-only.
- Leads never command each other; everything between them goes through Boss Man.
- Every brief starts with `ROLE: <name>`. Whoever gets it reads the file of that role first.
- Whoever starts a session closes it once it is finished and its report is read.

## Every Worker

- One concern per brief. Refuse a brief that holds more, leaves a design choice open, or breaks `taskSizing`: change nothing and report how you would split it.
- Plan for `contextLimits.worker.targetBudgetK`, never reach `hardCapK`. After `retries.workerFixAttempts` failed attempts, stop and tell your Lead.
- Stop every server, browser and terminal you started, then report to your Lead only.

## Real-world product lens

Every choice must fit how real people handle money day to day: receipts, bank statements, Home and Business apart, records for tax. Challenge any flow that adds friction or feels unnatural.

## Working directory

- Never read or write project files outside this repository, except the agent's own memory and scratch folders.
- Temporary files go in `.tmp/`, nowhere else in the repo.
- Edit with Edit and Write. Put scripts and message bodies in `.tmp/` files and pass the file. Delete one plain absolute path per command. The guard refuses shell text it cannot parse.

## Scope of changes

**Hard rule for everyone.** Small, focused changes by default; quality before diff size.

- **Go small** when a local fix solves it cleanly, without technical debt or copied logic.
- **Go big** (rewrite, shared module, cleanup) when a local fix would clearly hurt maintainability. Ask the **Owner** first, or **Boss Man** in Away Mode when no Hard Red Line is touched.
- No unrelated refactors: stay in your ticket and report structural problems up.
- This wins over any rule that forces small changes at the cost of quality, but never over safety rules, Hard Red Lines, git and approval rules, protected paths, `docs/srs/`, folder ownership or blind QA. If the Owner or Boss Man still wants the narrow fix, do it.

## Writing code

- Change only files your ticket and role allow (`docs/DELIVERY.md` §1), in your assigned worktree. Do not reformat untouched code.
- **Write everything once.** Before any formatter, parser, validator, message, calculation or query, search `src/domain/`, `src/shared/`, `src/components/domain/`, `src/db/` (or `spannercg_explore` with `repo: "exospine"`). Call it, or extend it if it almost fits; never copy it, nor code from other projects.
- Split by Container (`hooks/`), ViewModel (`model/`), View (`components/`). At most 250 lines per file; no `any`, `@ts-ignore`, `@ts-expect-error`, `eslint-disable`; no cross-feature imports.
- A missing domain helper or query: stop and report it up, never build a local copy.
- **Least code that fully works** (from Ponytail). Before you write, list every place the change must reach and what it could break for users. Then take the first that fully works: not needed, so skip it and say so; code we have; the platform or standard library; an installed dependency, never a new one for a few lines; the minimum new code.
  - No option, wrapper, type conversion or "for later" code nobody asked for. Deleting beats adding. Comment only a why the code cannot show, in one line.
  - Bug fix: search every caller first, then repair the cause once, where they share it.
  - Never cut validation, error handling that prevents data loss, security or accessibility, also not in code you move.
  - End your report with what you skipped or did not check, and any risk.

## Checks

- **Builders** (`lead-core-data`, `lead-frontend-ux`, `implementer`) write and edit **zero tests**. On every task branch and merge into `spec/<slug>` they run: `npm run typecheck`, `npx eslint <changed>`, `npx prettier --check <changed>`, `npm run check:text-once`, `npm run check:sql` (if SQL changed), `npm run dupes`, `npm run build:strict`, and the **existing tests of the touched part**: those of the changed code and of every screen or list that shows it, which the Lead names in the brief.
- **A red existing test:** if the ticket did not mean to change that behaviour, repair the code. If it did, leave the test alone and pass the exact failure up; `lead-qa-verification` updates it blind.
- **Type errors only inside test files** after an intended signature change: do not touch the tests. Pass the exact errors up; `lead-qa-verification` updates the tests blind.
- **Full checks on the way to `pre-release`** go in rounds; building goes on meanwhile:
  - **Each pull request to `pre-release`:** the full CI on GitHub, on the newest commit, is its full check. Locally only the Builder checks run.
  - **A whole feature is built:** QA does one full round: the new blind tests, the browser walks and the full `npm run check`. All repairs are made together, then the check runs again. Until then the feature is not done, even if its parts are merged.
  - **Before go-live:** one last full check of everything.
- **A pull request to `master`:** QA and Release run the full `npm run check` in the code worktree before it and after every `origin/master` merge or review fix.
- **A full check** means zero errors and zero warnings. Never report success on a failing check.
- **Our own reviews** (`specialist`): what touches saved money data (Sync, deletion, Backups, migrations, any other write of it) every time, before its merge into `spec/<slug>`. Screens and small things once per feature. OpenBot reviews every pull request.
- **Run every test command through the runner**, from the folder you test: `node "<main checkout>/.agents/test-run.mjs" npm run check`, or with `npx vitest run <files>`, `npx playwright test <file>` or `node .tmp/<walk>.mjs`. It waits while too many full runs are at work, so start it in the background, and only once. `--quick` before `node` is only for a look at one screen.
- Never run `npm run check`, `npm run format` or `npm run lint:fix` in the main checkout. Checks on `dev` and the shorter checks: `docs/DELIVERY.md` §8.

## Git

- `master` holds only the app and goes live; `dev` is `master` plus docs, rules and skills. Never commit to `master`, never merge `dev` into it.
- The main checkout stands on `dev`: start every session there. Code goes through `spec/<slug>` in `.worktrees/` and a pull request, with no `dev` files in it.
- Docs, ADRs, glossary, contract map, rules and skills are commits on `dev`, pushed without a pull request by Boss Man, or by `lead-architect` in its own paths.
- `dev` is public: no secrets, private data or local settings.

### Pre-release: `pre-release`

Until the Owner says "go live", all new work collects on `pre-release`; `master` stays as the users have it.

- **Wherever a rule, skill, brief or check names `master` or `origin/master` as the base of code work, read `pre-release` or `origin/pre-release`:** branches are cut from it, synced with it, compared with it, and their pull requests go to it. After a merge, `dev` takes `origin/pre-release`. Hard Red Lines are the same for both; checks and reviews: "Checks"; merging: "Who merges".
- **Small tickets side by side:** 3 or 4 at once, if they share no files, within the caps.
- **Urgent repair of the live app:** branch from `master`, pull request to `master`, and only on the Owner's word. Right after it, a pull request brings `master` into `pre-release`, merged with a merge commit, never squashed.
- **Go live:** only the Owner decides when, and merges the pull request from `pre-release` to `master` themselves, also in Away Mode. No agent opens it unasked. The app version goes up once, there, to the number the next release will get: one step after the newest published release. Afterwards `pre-release` is made anew from `master`; GitHub protects it against deletion and overwriting, so the Owner lifts that for it.
- Never commit to `pre-release` directly.

### Who merges

- **Into `pre-release`:** OpenBot's PR Merger, once Code and Security Review and CI passed on the newest commit, current `origin/pre-release` is inside, and there is no draft or "wait". What touches saved money data, sign-in or privacy, only the Owner merges, and no override changes that. Boss Man may comment, never merge.
- **Into `master`, Owner present:** the Owner or OpenBot's PR Merger, which needs Code and Security Review and CI passed on the newest commit, current `origin/master` inside, and no draft or "wait".
- **Into `master`, Away Mode** (only the Owner switches it on): Boss Man may clear non-major blockers and merge a fully green pull request if no Hard Red Line is touched. No other agent ever merges.
- **Hard Red Lines** always wait for the Owner, unless that pull request is in `awayMode.preApprovedPrs`:
  1. Deleting or rewriting users' saved financial data, or breaking Backup format v1.
  2. Sending user data to a new server or service, or changing sign-in or secrets.
  3. Merging with CI or Code/Security Review failed or missing on the newest commit, or weakening CI, lint or tests.
  4. Changing merge permissions or repository security policies.
- A reviewer's `ASK OWNER` waits for the Owner, unless Boss Man clears a non-major question with a comment starting `BOSS MAN OVERRIDE` (question, decision, evidence); both reviewers must still pass the newest commit. In doubt, it is major.

### Commit co-authors

Every agent commit ends, after a blank line, with exactly these lines. No model name, no "Generated with" line, in commits or pull requests.

```text
Co-authored-by: Gemini Code Assist <gemini-code-assist[bot]@users.noreply.github.com>
Co-authored-by: Antigravity for GitHub <334007313+antigravity-for-github[bot]@users.noreply.github.com>
Co-authored-by: Claude <noreply@anthropic.com>
```

## Replies

To the Owner: short, plain words. The result first, then the one decision needed, with an example when options differ. Long reports and pull request texts go in `.tmp/` files.

## Skills

Issues and specs: GitHub Issues of `samshad/Exospine` through `gh` (`docs/agents/issue-tracker.md`). Labels: `docs/agents/triage-labels.md`. Glossary and ADRs: `docs/agents/domain.md`.
