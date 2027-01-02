# Exospine Architecture

Exospine Finance is a web-only, local-first finance tracker. Each browser (a "Device") holds a full copy of the data in SQLite and syncs it through the user's own Google Drive. There is no server database.

This document describes how the code is organised and which rules are non-negotiable. Product behaviour, domain rules and screens are specified in the read-only reference documents:

| Document | Contents |
| --- | --- |
| [`docs/srs/01-PRODUCT-REQUIREMENTS.md`](srs/01-PRODUCT-REQUIREMENTS.md) | What the product does and why |
| [`docs/srs/02-SYSTEM-AND-DOMAIN-SPEC.md`](srs/02-SYSTEM-AND-DOMAIN-SPEC.md) | Canonical terms, entities, business rules, sync |
| [`docs/srs/03-UI-BLUEPRINT.md`](srs/03-UI-BLUEPRINT.md) | Navigation, routes, screens, design tokens |

Cited below as "01", "02" and "03". **Nothing in `docs/srs/` is ever edited.**

The build order and the map of shared contracts are in [`docs/ROADMAP.md`](ROADMAP.md); who owns which folder and how work moves to `master` is in [`docs/DELIVERY.md`](DELIVERY.md). Terms are defined in [`GLOSSARY.md`](../GLOSSARY.md), and decisions that settle or override a point in the specs are recorded in [`docs/adr/`](adr/).

## Contents

1. [Stack](#1-stack)
2. [Directory map](#2-directory-map)
3. [Pattern 1: Component Boundary Layers](#3-pattern-1-component-boundary-layers)
4. [Pattern 2: Container / ViewModel / View](#4-pattern-2-container--viewmodel--view)
5. [Pattern 3: Local-First State Ownership](#5-pattern-3-local-first-state-ownership)
6. [Pattern 4: SQLite Web Worker + Drive sync](#6-pattern-4-sqlite-web-worker--drive-sync)
7. [Domain invariants](#7-domain-invariants)
8. [Guardrails enforced by tooling](#8-guardrails-enforced-by-tooling)

## 1. Stack

| Concern        | Choice                                                              |
| -------------- | ------------------------------------------------------------------- |
| Build          | Vite, React, TypeScript (strict), native npm                        |
| Styling and UI | Tailwind CSS, shadcn/ui primitives (Radix), Lucide icons            |
| Routing        | React Router (real browser addresses, 03 §1.2)                      |
| State          | TanStack Query over the local database; Zustand for shared UI state |
| Large data     | TanStack Table, TanStack Virtual                                    |
| Local database | `@sqlite.org/sqlite-wasm`, `opfs-sahpool` VFS, in a Web Worker      |
| Validation     | Zod                                                                 |
| Quality        | Vitest, React Testing Library, jsdom, ESLint, Prettier              |

The Node version is pinned in `.nvmrc`. `@/…` resolves to `src/…` in both TypeScript and Vite.

## 2. Directory map

```
src/
  app/                    App shell and composition root
    main.tsx              Browser entry (loaded by index.html)
    App.tsx               Providers + router
    layouts/              Shell layouts (top bar, tabs, banners)
    pages/                Route-level page composition
    providers/            Global providers (query client, toasts)
    router/               Route table and Workspace list
    update/               The one service-worker update port
    state/                Zustand stores for shared UI state
    styles/globals.css    Tailwind entry and theme tokens
  features/<feature>/     One folder per feature (see Pattern 2)
    index.ts              The feature's only public entry point
    hooks/                Container
    model/                ViewModel
    components/           View
    __tests__/
  components/
    ui/                   Generic shadcn/ui primitives
    domain/               Reusable domain presentation blocks
  domain/                 Pure TypeScript domain model and rules
  db/                     Local database layer
    client/               DbClient interface, worker protocol and worker client
    worker/               SQLite WASM Web Worker and the shared SQL engine
    testing/              In-memory client for tests only (`@/db/testing`)
    schema/               Migration runner and additive migrations
    repositories/         Queries (filter, aggregate, paginate in SQL)
    save/                 Save Tracker, `saveThroughTracker` (`save-write.ts`), typed save keys and the browser ports
    snapshot/             Backup, Restore and Clear this device
    tabs/                 One tab at a time: tab ownership, messages and adapters
    startup/              Storage support check and `startDatabase`
    hooks/                Database provider, query keys, TanStack Query hooks
    dev/                  Demo data for development
  shared/                 Generic non-domain utilities
    lib/  hooks/
  test/setup.ts           Vitest setup (jest-dom matchers, cleanup)
  test/mock-device-clock.ts  Fake device clock and zone: `vi.mock` it in any test that touches dates
  test/mock-media-width.ts  `mockMediaWidth` and `clearMediaWidth`: fake the screen width for `matchMedia` in a test
docs/                     Only on the `dev` branch
  ARCHITECTURE.md         This file
  ROADMAP.md              Milestones, specs and the contract map
  DELIVERY.md             Lanes, ownership and the build workflow
  adr/                    Decision records
  specs/                  Build plans, one per spec
  srs/                    Read-only reference specs
.github/workflows/ci.yml  Runs the steps of `npm run check` (tests in parts), the real-browser test and the stress job, then deploys `master`
```

Features: `overview`, `entries`, `accounts`, `books`, `categories`, `recently-deleted`, `scheduled`, `budgets`, `goals-loans`, `reports`, `tax`, `settings`, `sync`.

Every file under `src/` must sit in one of these folders; a file anywhere else fails lint.

## 3. Pattern 1: Component Boundary Layers

Code is split into layers, and imports only point "down":

```
app  ──►  features/<feature>  ──►  components/domain  ──►  components/ui
 │              │                        │                      │
 │              ├──► db ──► domain ◄─────┘                      │
 └──────────────┴──────────────► shared ◄───────────────────────┘
```

| Layer | Holds | May import |
| --- | --- | --- |
| `src/domain/` | Types, branded primitives, validation, financial math | `domain` only; no npm package except `zod` |
| `src/shared/` | Generic utilities, and texts and addresses used by several features; never a money rule | `shared` |
| `src/db/` | SQLite worker, persistence, sync plumbing, query hooks | `db`, `domain`, `shared` |
| `src/components/ui/` | Generic primitives; zero business or domain knowledge | `ui`, `shared` |
| `src/components/domain/` | Domain presentation blocks (`MoneyAmount`, `BookPill`, …); pure UI, no data fetching. Also the home of device-bound domain helpers (`device-today.ts`, `currency-registry.ts`). Which Categories a picker shows first is a domain rule: `firstChoices` in `src/domain/categories/category-help.ts` | `domain-ui`, `ui`, `domain`, `shared` |
| `src/features/<feature>/` | One isolated feature | `domain`, `db`, `shared`, `ui`, `domain-ui`, and its own folder |
| `src/app/` | Shell, router, providers, page composition | Everything; features only through their `index.ts` |

Rules that follow from the table:

- **No cross-feature coupling.** A feature never imports another feature, not even its `index.ts`. Something two features need moves down into `components/domain/`, `domain/`, `db/` or `shared/`, or is composed by `app/`.
- **One public door per feature.** `app/` imports `@/features/<feature>` only; everything else in the folder is private.
- **UI never reaches the database.** `components/ui/` and `components/domain/` cannot import `db/` or TanStack Query.
- **SQLite stays in `db/`.** No other layer may import `@sqlite.org/sqlite-wasm`.

## 4. Pattern 2: Container / ViewModel / View

Inside every feature, each concern has its own folder:

| Folder | Role | Contains | Must not contain |
| --- | --- | --- | --- |
| `hooks/` | **Container** | Data fetching through `db` hooks, mutations, state orchestration | JSX, `useDatabase`, TanStack Query (a missing read or write gets a repository query and a hook in `db/`) |
| `model/` | **ViewModel** | Pure TypeScript: formatting, calculations, mapping rows to view data | React, UI components, `db`, imports from `hooks/` or `components/` |
| `components/` | **View** | Pure JSX that receives props and callbacks | `db`, TanStack Query, imports from `hooks/` |
| `__tests__/` | Tests | Unit tests for `model/`, component tests for `components/` | Full flow tests (router + database): those live in `src/app/__tests__/` |

A route-level page wires them together: it calls the Container hook, passes the result through ViewModel functions, and hands plain props to View components. The feature's `index.ts` exports that page (and nothing internal).

Business rules do not belong in a feature's `model/`. A rule that is true of the domain (tax math, Book fallback, closed-account guards) lives once in `src/domain/`; `model/` only shapes domain results for one screen.

Files stay under 250 lines. When a screen grows, split it along these three roles rather than growing one file.

## 5. Pattern 3: Local-First State Ownership

Every piece of state has exactly one owner:

| State | Owner | Examples |
| --- | --- | --- |
| Persistent data | SQLite, reached through `src/db/` TanStack Query hooks. This is the app's "server state" equivalent. | Entries, accounts, budgets, synced settings |
| Shareable view state | React Router URL params | Entry Filter, report period, selected tab |
| Shared UI state | Zustand stores in `src/app/state/` | Book scope, theme mode, command palette open |
| Ephemeral UI state | Local React state | Open dialog, draft input text |

State used by one feature only, that must outlive one screen (an unsaved order, a copy being retried), lives in that feature's `hooks/` as a small Zustand store or a module-level value, with a doc comment naming its owner and lifetime. State shared across features stays in `src/app/state/`. One exception: a hold on something whose save is not surely settled, which several features ask at the press, is a module-level value in `src/components/domain/` (`held-entries.ts` for stored Entries, `held-loan-actions.ts` for Loan actions, `held-payments.ts` for Tax Filings).

Consequences:

- Ledger rows are never copied into global React state or a Zustand store. Filtering, aggregation and pagination happen in SQL; long lists are virtualised (01 §4.3).
- A mutation writes to SQLite and invalidates the affected queries; components re-read rather than patching caches by hand.
- A success toast or Undo that must outlive its screen (an editor that closes) hangs off `mutateAsync().then`: TanStack Query v5 skips the per-call `onSuccess` once the component unmounts.
- Anything a user could bookmark or share goes in the URL, with no data in the address (01 §5.3).
- Device preferences (theme, density, Primary Account) are stored per Device and never synced (02 §2.18).

## 6. Pattern 4: SQLite Web Worker + Drive sync

### Local storage

- SQLite WASM runs **only inside a Web Worker**, using the `opfs-sahpool` VFS. The main thread talks to it through a typed message client in `src/db/`.
- `opfs-sahpool` is chosen because it needs no cross-origin isolation. The app must **never** send `COOP` or `COEP` response headers: they would break the Google sign-in popup (02 §5.2.6). Do not add them to Vite, the preview server or hosting config.
- The response headers live in `public/_headers`; the policy there lets one outside script run, Cloudflare Web Analytics from `static.cloudflareinsights.com`, which Cloudflare adds at delivery, and the service worker's cache name follows that file, so a changed header reaches installed apps too.
- Startup: check storage support, open, run a trivial read, load device preferences, then run. Any failure shows the full-page storage error; there is no in-memory fallback (02 §5.2.2).
- **Save Tracker:** every write is tracked, retried every 30 s on failure, and the unsaved count survives a reload (02 §5.2.4).
- **Single-tab lock:** one tab owns the data at a time; a second tab offers "Use here" (02 §5.2.5).

### Sync and login

- A small stateless server handles only the Google login routes and holds one encrypted cookie. It never sees ledger data (02 §5.1).
- The browser calls Google Drive directly. Each Device writes one full-data file in the hidden app folder and reads everyone else's (02 §5.3.1).
- Merge is per row and per setting: newer "updated at" wins, delete markers are permanent, and ties are broken deterministically (02 §5.3.5).
- Safety nets: large-deletion brake, restore epochs, Safety Backups, and a stop when another Device runs a newer schema (02 §5.3, §5.4).

The local database is the source of truth for the UI. Sync changes SQLite; the UI finds out through query invalidation, the same way as for a local edit.

## 7. Domain invariants

These hold everywhere and are not open for redesign.

1. **Money is integer minor units.** Amounts are whole minor units plus a currency code, stored unsigned (`0 ≤ amount ≤ 2^53 − 1`). Direction (`inflow` | `outflow`) carries the sign. No floating-point money math. Rounding is half away from zero and happens only in the named places in 02 §4.1.3.
2. **Zero currency conversion.** Amounts in different currencies are never added, compared or converted. Every total is per currency. There is no Exchange Rate entity, service or screen. Main Currency is display-only (02 §4.1, §5.6).
3. **Civil dates.** Accounting dates are `YYYY-MM-DD` and never shift with time zones. Created, updated and deleted instants are UTC milliseconds (02 §4.18).
4. **Books, not departments.** The only split is `Book`: built-in Home (fixed id `home`) plus user-created business Books. There is no "Unassigned" Book and no Books on/off setting. A missing Book always reads as Home. Book controls show only while an active business Book exists (02 §4.2).
5. **Single source of truth for rules.** Closed-account read-only guards, Book fallback, the tax formula (`amount × rate / (100 + rate)`, half away from zero), refund netting and Counting Policies are each written once in `src/domain/` and imported everywhere (02 §6.35).
6. **Local-first storage safety.** See Pattern 4: worker-only SQLite, no isolation headers, no ledger in global state.
7. **Local ACID, cross-Device eventual consistency.** Every local database write, above all any multi-row or cross-table one (a starting balance, a Transfer, Account close, Undo or merge, bulk edits, imports, restores), runs inside one SQLite transaction (`BEGIN … COMMIT`): it succeeds whole or rolls back completely. The single-tab lock and the single SQLite Web Worker give local isolation; `opfs-sahpool` and the Save Tracker give durability. Cross-Device Google Drive sync is eventually consistent on purpose: per-row `updated_at` merge, Delete Markers, and Needs Attention for conflicts. Every write that changes a row stamps `updated_at = MAX(<now>, updated_at + 1)` (upserts: `MAX(excluded.updated_at, <table>.updated_at + 1)`; a form change of a limit, a mode switch or a currency change, gives it its own stamp plus 1), so a change always moves forward even when this Device's clock runs behind.
8. **Additive-only schema evolution.** After v1, changes add optional or defaulted fields and new entities only. Columns are never renamed, retyped or reused. Every version reads older data and ignores unknown newer fields (02 §5.7).
9. **Frozen defaults.** Every "Default" answer in 01 §5, 02 §6 and 03 §5 is final unless a ticket explicitly overrides it.
10. **Own code.** All code is written for this repo; none is pasted from another project. Web only, English only, CSV the only export.

## 8. Guardrails enforced by tooling

`npm run check` runs every step listed in `scripts/check.mjs` (types, lint, the SQL and text checks, tests, duplicates, the strict build, formatting), the tests beside the lighter steps, stops at the first red step and must pass with zero warnings. The contract map and co-author checks live on `dev` and are run by hand (`AGENTS.md`). CI runs it on every pull request to `master`, one lane to a job: the lighter steps on one machine and the tests in ten parts on machines of their own (one part on the self-hosted runner). Beside them run the real-browser test and the stress job, which repeats each test file that the pull request adds or changes, or whose helper it changes, up to 20 times (`scripts/stress-tests.mjs`); one red repeat makes it red. A change to `src/test/setup.ts`, or to a file that only it imports, repeats nothing. The job "Typecheck, lint, test, build", which the merge waits for, runs only on pull requests and is green only when all of these are. A push to `master` runs the lighter steps and the tests again, unless `scripts/tested-before.mjs` proves through GitHub that the merged pull request's newest run tested exactly the same files, all green at the first try; then only the "App files only" check runs. Any doubt means the full run. When both pass, a separate job on GitHub's own runner always builds the same commit afresh, runs the real-browser test on that build and deploys it. Spec merges are checked locally. When only Markdown outside `src/`, `public/`, `e2e/` and `scripts/` changed, CI runs just the formatting check on the pull request, and neither tests nor deploys on `master`.

| Guardrail | Enforced by |
| --- | --- |
| `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitReturns` | `tsconfig.app.json`, `tsconfig.node.json` |
| Layer import rules, feature isolation, feature entry points | `eslint-plugin-boundaries` (`boundaries/dependencies`) |
| Container / ViewModel / View import rules | `boundaries/dependencies` file categories |
| Features reach the database only through named `db` hooks (no `useDatabase`, no TanStack Query), by alias or relative path | `boundaries/dependencies`, `no-restricted-imports` |
| Features read today through `useDeviceToday()` or `useOpenedOnToday()`, never `deviceToday`, by alias or relative path | `no-restricted-imports` |
| A feature page (a `.tsx` file at the feature root) reads data through its `hooks/`, never `src/db`; `hooks/`, `model/` and `components/` never import a page | `boundaries/dependencies` (`feature-page` category) |
| Every lazy page is made with `lazyNamed` (`src/shared/lib/lazy-page`), so app tests preload them all | `no-restricted-imports` (`react` `lazy`) |
| `domain` free of React, SQLite and every host global (browser, worker, Node); the language built-ins and `URLSearchParams` stay allowed | `boundaries/dependencies`, `no-restricted-globals` |
| SQLite imported only from `db` | `boundaries/dependencies` |
| No file outside the directory map | `boundaries/no-unknown-files` |
| Files at most 250 lines (600 for tests), blank lines and comments excluded | `max-lines` |
| No `any`, no unused variables | `typescript-eslint` strict type-checked rules |
| No `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` | `@typescript-eslint/ban-ts-comment` |
| No `eslint-disable` comments | `noInlineConfig` + `--max-warnings 0` |
| No cross-origin isolation headers | `no-restricted-syntax` |
| No SQL in `src/db/hooks/`; each SQL statement written once, in one function (every string and template literal, read by the TypeScript parser); fails when there is no file to scan | `npm run check:sql` |
| Each rule, routine and message written once: renamed copies of 60+ tokens fail; beside tests and CSS, excluded by path are only the three big barrels (`src/components/domain/index.ts`, `src/db/index.ts`, `src/domain/index.ts`) and three spots where jscpd does find clones: `src/components/ui/` (vendored shadcn), `src/domain/snapshot/backup-row-schemas.ts` (row types only) and `src/components/domain/CategoryIcon.tsx` (an icon table with one small component); each accepted spot carries a `jscpd:ignore` marker named in a build plan; fails when `src/` holds no file | `npm run dupes` (`.jscpd.json`) |
| A user-facing text (a string that starts with a capital, in a top-level `const`, exported or not, or returned by a top-level function) is written in one module under `src/`; texts typed inline are not seen, and generic UI labels (Save, Cancel, None and the like) are ignored; the accepted copies sit in `scripts/text-once-baseline.json`, which only shrinks: a stale entry fails; every entry there carries a class and a reason, `same word, different job: <reason>`, and any other value fails, such as a bare class or `real copy: <home>`: a real copy gets one home instead of an entry | `npm run check:text-once` |
| No visible text in `src/app/`, `src/features/`, `src/components/domain/`, `src/domain/` or `src/shared/` holds a word `GLOSSARY.md` says to avoid; string literals that start with a lower-case letter are not seen; `scripts/avoided-words.json` holds the words checked, the words skipped and the exact texts allowed, the last two each with a reason, and a stale allowed text fails; where `GLOSSARY.md` is present (`dev` only), every word on its `_Avoid_:` lines must be checked or skipped, and every listed word must still be on such a line; fails when there is no file to scan | `npm run check:words` (`scripts/check-avoided-words.mjs`) |
| Every commit in `origin/master..HEAD` carries the three `AGENTS.md` co-author trailers; a GitHub-committed commit and a non-merge commit with none of them are skipped, a merge with none or any commit with one or two fails; local runs only, since CI has no such range | `node scripts/check-trailers.mjs <worktree>`, from the main checkout |
| The main chunk holds no `src/features/*/{components,model,hooks}/` or `src/db/repositories/` module that is not in `scripts/main-modules-baseline.json` (shrink-only: a stale entry fails, and on every pull request `scripts/check-baseline-growth.mjs` fails on an entry that `origin/master` does not have); lazy-load it (`lazyNamed` / `lazyRoute`) or cut the eager import. Backstop: the chunk stays within 10 kB of `scripts/chunk-baseline.json`; set `mainChunkKb` to the measured size, with a `reason` that starts with that size, once per slice, at slice end, in its own reviewed commit, only when the module check is clean | `npm run build:strict` |
| `updated_at` writes in `src/db/repositories/` use `MAX(`; every `UPDATE` of a synced table and every `DO UPDATE SET` there fills in `SET_STAMP` or `upsertStamp`, or is an exception listed in the test with its reason (one that matches nothing fails) | `src/db/__tests__/stamp-rule.test.ts` |
| Tests run in `America/Halifax` on every machine, the fake device clock's zone | `vite.config.ts` `test.env.TZ`, `src/test/__tests__/time-zone.test.ts` |

The rules live in `eslint.config.js`. If a rule blocks legitimate work, change the rule in a reviewed commit; do not work around it.
