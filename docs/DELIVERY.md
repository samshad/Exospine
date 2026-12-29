# How Exospine Is Built

The rules that let specialized Leads and Workers build at the same time without breaking the architecture or writing the same thing twice. [`ARCHITECTURE.md`](ARCHITECTURE.md) says how the code is shaped; [`ROADMAP.md`](ROADMAP.md) says what is built and in which order; this file says who owns what, and how a piece of work moves from an idea to `master`.

## 1. Specialized Leads & Exclusive Ownership

Work is split across five Tier 2 Specialized Leads (Depth 1), coordinated by **Boss Man** (`/bossman`, Depth 0). Every folder, config, and artifact type has exactly **one** owner (zero overlap).

| Lead Skill | Exclusive Ownership | Typical Work |
| --- | --- | --- |
| **`lead-architect`** | `docs/specs/`, `docs/adr/`, `GLOSSARY.md`, `docs/ROADMAP.md` (on `dev` only; zero `src/` edits) | Grilling prep, Spec, Build Plan, Tickets, `plan-check`, post-merge ADRs/Glossary/contract map |
| **`lead-core-data`** | `src/domain/`, `src/db/`, `src/shared/`, `servers/login/`, root app/build configs (`package.json`, `vite.config.ts`, `eslint.config.js`, `tsconfig*.json`, `wrangler.jsonc`, `.jscpd.json`, `scripts/*-baseline.json`) | Domain rules, schema & additive migrations, repositories, data hooks, shared non-UI helpers, stateless login server (reviewed by `lead-release-security`) |
| **`lead-frontend-ux`** | `src/components/ui/`, `src/components/domain/`, `src/features/`, `src/app/`, CSS/Tailwind configs | UI component library, shared domain UI blocks, feature `hooks/model/components`, forms, charts, routing, 320px & a11y |
| **`lead-qa-verification`** | `**/__tests__/`, `*.test.ts(x)`, `src/test/`, `e2e/`, `playwright.config.ts`, walk reports in `.tmp/` (**100% blind to impl**) | Spec-driven tests at the 3 public seams, Orca browser walks, full `npm run check` |
| **`lead-release-security`** | Release gate, PR lifecycle, worktree hygiene, `.github/workflows/**`, `public/_headers`, `public/privacy.html`, `public/robots.txt`, `scripts/headers.test.mjs` | `origin/master` sync, whole-branch Standards/Spec/Security/Drift reviews, PR open, post-merge `dev` sync |

All protected workflow/governance files (`AGENTS.md`, `.agents/**`, `.claude/**`, `docs/DELIVERY.md`, `docs/agents/**`, etc.) are locked to the **Owner + Boss Man ONLY**.

Two unrelated slices in different folders can run in parallel (up to the caps in `.agents/workflow.config.json`).

## 2. Contract first

Every spec is built in two steps:

1. **Core & Data contract (first).** `lead-core-data` delivers everything the spec adds in `src/domain/`, `src/db/`, and `src/shared/` (types, rules, migrations, repositories, query hooks) and passes a read-only `specialist` contract-diff Spec review before Frontend starts.
2. **Frontend & UX slices (next).** `lead-frontend-ux` builds shared UI blocks (`src/components/domain/`) and vertical feature slices (`src/features/`, `src/app/`) against the merged Core contract.

If Frontend finds it needs a missing domain rule, query, or hook, it stops and escalates to **Boss Man**, who dispatches a small follow-up slice to `lead-core-data` — never a local copy.

## 3. One home for everything

Before writing a formatter, parser, validator, calculation, query or reusable component, look it up in the **contract map** in [`ROADMAP.md`](ROADMAP.md#contract-map) and search `src/domain/`, `src/db/`, `src/shared/` and `src/components/domain/` (or query `spannercg_explore` with `repo: "exospine"`).

| If it is…                                              | It lives in…             |
| ------------------------------------------------------ | ------------------------ |
| A rule that is true of money, dates, Books, Entries    | `src/domain/`            |
| SQL, a table, a row-to-type mapper                     | `src/db/repositories/`   |
| A data hook or a query key                             | `src/db/hooks/`          |
| UI that shows a domain value and is used by 2+ screens | `src/components/domain/` |
| A generic helper with no money knowledge               | `src/shared/`            |
| Shaping data for one screen                            | that feature's `model/`  |

Two features need the same thing: it moves down, through a Core or shared-UI slice. It is never copied and never imported across features.

## 4. Shared files that many teams touch

These files are **one line per area, sorted A to Z, append only**. A ticket adds its line and changes nothing else, so parallel merges stay trivial.

- `src/domain/index.ts` and `src/db/index.ts`: one `export * from './<area>'` per area.
- `src/db/schema/migrations.ts`: one import and one list entry per migration.
- `src/db/hooks/query-keys.ts`: one spread per area; each area keeps its keys in `query-keys/<area>.ts`.
- `src/app/router/routes.ts`: one spread per feature; each feature exports its own `routes` from its `index.ts`.
- `src/components/domain/index.ts`: one export per block.

## 5. Migrations

- Each migration has an id `NNNN-name`. The roadmap gives every spec its own block of ten ids (for example `0220` to `0229`), so teams never collide.
- The database records every applied id. Migrations are applied in id order, and one that lands later with a lower id is still applied (ADR 0008).
- A migration touches only tables its own spec owns. There are no foreign keys; integrity is an app rule (02 §3).
- A table is created **complete**: every field 02 §2 lists for it, even when the screen for a field comes in a later spec (ADR 0009).
- Every synced table has `id`, `created_at` and `updated_at`.

## 6. From idea to `master`

Each spec in the roadmap has a **seed issue** on GitHub. Start **Boss Man** (`/bossman #N`) and Boss Man orchestrates the 5-Lead pipeline:

| Stage | Lead | Result |
| --- | --- | --- |
| 1. Plan & Tickets | `lead-architect` | `/grill-with-docs #N` (settling only items under "To settle", never reopening SRS defaults/ADRs), `/to-spec`, `docs/specs/<code>-build-plan.md` + independent `plan-check`, `/to-tickets #S` with blocking links |
| 2. Core & Data | `lead-core-data` | Domain rules, migrations, repositories, hooks (zero tests), read-only `specialist` review + contract-diff Spec review, `--no-ff` merge into `spec/<slug>` |
| 3. Frontend & UX | `lead-frontend-ux` | Shared UI blocks + feature screens (zero tests), read-only `specialist` review, `--no-ff` merge into `spec/<slug>` |
| 4. Blind QA | `lead-qa-verification` | 100% blind spec tests at the 3 public seams, Orca browser walks (desktop, 360px, 320px), blind `specialist` audit, `--no-ff` merge, full `npm run check` green |
| 5. Release & PR | `lead-release-security` | `origin/master` sync, whole-branch Standards/Spec/Security/Drift reviews, trailer/app-only/protected-path checks, push `spec/<slug>`, open PR targeting `master` |
| 6. Post-merge | `lead-release-security` → `lead-architect` | Remove worktrees/branches, merge `origin/master` → `dev`, check contract map, land drafted ADRs/Glossary/contract-map rows on `dev`, run `/retro` (proposals to Boss Man only) |

A seed is ready to start when every seed it is blocked by is closed. The seed is closed when its pull request is merged. For small bug fixes, Boss Man uses the fast path (skipping unneeded Leads).

## 7. Branches and pull requests

- `master` holds only the app. Docs, ADRs, the contract map, rules and skills are commits on `dev`, without a pull request, and `dev` is never merged into `master` (`AGENTS.md`, "Two branches"). A pull request holds none of those files.
- One `spec/<code>-<slug>` branch per spec, cut from `origin/master` when the spec starts. A spec with more than about eight tickets is split into two or three branches and pull requests, as M1 was.
- One worktree per writing task under `.worktrees/`, branched from the `spec/` branch.
- Nobody commits to `master`. Only the Owner, OpenBot PR Merger, or Boss Man under Away Mode (when zero Hard Red Lines trigger — see `AGENTS.md`) merges pull requests into `master`.
- A pull request is ready only when its base is `master`, its branch contains the current `origin/master`, and `npm run check` (or the shorter check `AGENTS.md` allows) and CI passed on that tip. When another pull request merges into `master`, merge `master` into each open pull request again and re-run both before calling it ready.

When a spec is split into stacked branches (the child cut from the base spec branch) and the base pull request squash-merges into `master`, bring the child up to date this way, with no hand conflict resolution:

Preconditions (after `git fetch`): (a) `git rev-parse origin/master^{tree}` equals `git rev-parse <base-branch-final-tip>^{tree}`; (b) `git merge-base --is-ancestor <base-branch-final-tip> HEAD` succeeds on the child. If (b) fails, first merge the base's final tip into the child, then continue. If (a) fails, `master` changed beyond the base pull request: stop and do a normal merge.

1. On the child branch, run `git merge -s ours origin/master` and commit with the `AGENTS.md` trailers.
2. Confirm the child's tree is unchanged: `git rev-parse HEAD^{tree}` equals `git rev-parse HEAD^1^{tree}`.
3. Run the full `npm run check`.
4. Push.

## 8. Done means

- `npm run check` passes with zero errors and zero warnings.
- Every acceptance criterion is covered by a blind test at one of the three client seams (domain exports, the database client, or the rendered app) or, for server code, the server's public HTTP request handler seam with a fake upstream.
- No new helper duplicates one in the contract map.
- Screens use real buttons and links, labelled controls, keyboard access and theme tokens only. The M6 audit should find nothing structural.
- `GLOSSARY.md`, the ADRs and the contract map are updated on `dev` when the work changed them, right after its pull request is merged, and `node scripts/check-domain-contract-map.mjs` passes there.

## 9. Releases

- **MVP (0.1)** is M1 plus M2. It is the first version real money data lives in, so from that release on the stored format is version 1 and every schema change is additive (02 §5.7).
- Every later milestone is a release of its own.
