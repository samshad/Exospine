# How Exospine Is Built

The rules that let several teams build at the same time without breaking the architecture or writing the same thing twice. [`ARCHITECTURE.md`](ARCHITECTURE.md) says how the code is shaped; [`ROADMAP.md`](ROADMAP.md) says what is built and in which order; this file says who may touch what, and how a piece of work moves from an idea to `master`.

## 1. Lanes

Work is split into four lanes. A lane is a set of folders with one owner. A team (or one agent session) works in one lane at a time.

| Lane | Owns | Typical work |
| --- | --- | --- |
| **Core** | `src/domain/`, `src/db/`, `src/shared/`, `src/components/ui/`, `src/components/domain/`, config files | Rules, schema, repositories, hooks, shared UI |
| **Ledger** | `src/features/accounts`, `entries`, `categories`, `books` | Everyday money screens |
| **Insight** | `src/features/overview`, `scheduled`, `budgets`, `goals-loans`, `reports`, `tax` | Planning and reporting screens |
| **Platform** | `src/app/`, `src/features/settings`, `recently-deleted`, `sync`, the login server, CI and release | Shell, settings, data safety, sync, shipping |

Every spec in the roadmap names its lane. Two specs in different lanes can always run in parallel. Two specs in the same lane can run in parallel only when they own different feature folders.

## 2. Contract first

Every spec is built in two steps:

1. **Contract ticket (always ticket 1).** Everything the spec adds outside its own feature folder: domain types and rules, its migration, repositories, query hooks, and shared UI blocks in `src/components/domain/`. The Core lane reviews it. It merges into the `spec/` branch before any other ticket of that spec starts.
2. **Feature tickets.** Vertical slices that touch only the spec's own feature folder (and `src/app/` for routes). They use the contract; they do not change it.

A feature ticket that finds it needs a new domain rule, query or shared block stops and reports it. The fix is a small follow-up contract ticket, never a local copy.

## 3. One home for everything

Before writing a formatter, parser, validator, calculation, query or reusable component, look it up in the **contract map** in [`ROADMAP.md`](ROADMAP.md#contract-map) and search `src/domain/`, `src/db/`, `src/shared/` and `src/components/domain/`.

| If it is…                                              | It lives in…             |
| ------------------------------------------------------ | ------------------------ |
| A rule that is true of money, dates, Books, Entries    | `src/domain/`            |
| SQL, a table, a row-to-type mapper                     | `src/db/repositories/`   |
| A data hook or a query key                             | `src/db/hooks/`          |
| UI that shows a domain value and is used by 2+ screens | `src/components/domain/` |
| A generic helper with no money knowledge               | `src/shared/`            |
| Shaping data for one screen                            | that feature's `model/`  |

Two features need the same thing: it moves down, through a contract ticket. It is never copied and never imported across features.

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

Each spec in the roadmap already has a **seed issue** on GitHub. To build one, give the model the seed issue number and run these steps in order:

| Step | Command | Result |
| --- | --- | --- |
| 1 | `/grill-with-docs #N` | Open questions settled; the words for `GLOSSARY.md` and the ADRs drafted (they go on `dev` after the merge, §8) |
| 2 | `/to-spec` | Spec issue under the milestone, label `ready-for-agent` |
| 3 | build plan | `docs/specs/<code>-build-plan.md` on `dev`: files, names, signatures, schema, order. A subagent writes it from `.agents/skills/implement-spec/write-plan.md` |
| 4 | `/to-tickets #S` | Sub-issues with blocking links; ticket 1 is the contract ticket |
| 5 | `/implement-spec #N` | Orchestrating the implementation of the `spec/` |
| 6 | /retro | What to change in `AGENTS.md`, this file or the ADRs, committed on `dev` |
| 7 | pull request | `spec/<code>-<slug>` into `master`; the owner or PR Merger merges (`AGENTS.md`) |

A seed is ready to start when every seed it is blocked by is closed. The seed is closed when its pull request is merged.

**A second pair of eyes (optional).** In a second session, on a different model from the working session's where possible, run `/oversee #N`. Paste each round of questions and each report from the working session into it. It checks them against the repo, the issues and the rules, says what the owner still has to decide, and drafts the reply to paste back. It is read-only and keeps its decision record in `.tmp/oversee-<code>/log.md`, which the milestone audit reads.

`/grill-with-docs #N` does not reopen what is settled: the SRS defaults, the ADRs, the contract map, and this file. It only asks what the seed lists under "To settle".

## 7. Branches and pull requests

- `master` holds only the app. Docs, ADRs, the contract map, rules and skills are commits on `dev`, without a pull request, and `dev` is never merged into `master` (`AGENTS.md`, "Two branches"). A pull request holds none of those files.
- One `spec/<code>-<slug>` branch per spec, cut from `origin/master` when the spec starts. A spec with more than about eight tickets is split into two or three branches and pull requests, as M1 was.
- One worktree per ticket under `.worktrees/`, branched from the `spec/` branch.
- Nobody commits to `master`. Only the owner or PR Merger merges pull requests, under the rule in `AGENTS.md`.
- A pull request is ready for the owner only when its base is `master`, its branch contains the current `origin/master`, and `npm run check` (or the shorter check `AGENTS.md` allows) and CI passed on that tip. When another pull request merges into `master`, merge `master` into each open pull request again and re-run both before calling it ready: two pull requests that each pass alone can break `master` together.

When a spec is split into stacked branches (the child cut from the base spec branch) and the base pull request squash-merges into `master`, bring the child up to date this way, with no hand conflict resolution:

Preconditions (after `git fetch`): (a) `git rev-parse origin/master^{tree}` equals `git rev-parse <base-branch-final-tip>^{tree}`; (b) `git merge-base --is-ancestor <base-branch-final-tip> HEAD` succeeds on the child. If (b) fails, first merge the base's final tip into the child (the two-step merge M3.2c used), then continue. If (a) fails, `master` changed beyond the base pull request: stop and do a normal merge.

1. On the child branch, run `git merge -s ours origin/master` and commit with the `AGENTS.md` trailers.
2. Confirm the child's tree is unchanged: `git rev-parse HEAD^{tree}` equals `git rev-parse HEAD^1^{tree}`.
3. Run the full `npm run check`.
4. Push.

## 8. Done means

- `npm run check` passes with zero errors and zero warnings.
- Every acceptance criterion is covered by a test at one of the three seams: domain exports, the database client, or the rendered app.
- No new helper duplicates one in the contract map.
- Screens use real buttons and links, labelled controls, keyboard access and theme tokens only. The M6 audit should find nothing structural.
- `GLOSSARY.md`, the ADRs and the contract map are updated on `dev` when the work changed them, right after its pull request is merged, and `node scripts/check-domain-contract-map.mjs` passes there.

## 9. Releases

- **MVP (0.1)** is M1 plus M2. It is the first version real money data lives in, so from that release on the stored format is version 1 and every schema change is additive (02 §5.7).
- Every later milestone is a release of its own.
