# DRY Sweep Follow-ups Build Plan — Editor controls, `oneOf`, clearer names

Spec: `#213` (follow-ups 1, 2, 3, 4, 7) · Branch: `spec/dry-sweep-followups` · Tickets: `#223`–`#226` · No migration, no new query, no new SQL, no new text.

This is a no-behaviour-change refactor. Every user-facing text, toast, focus and disabled state stays as it is. Lines are on `master` at `ca10f0b`. No helper takes a caller-mode flag. Follow-ups 5 and 6 are wontfix (see `#213`).

## 1. Order of work

| # | Issue | Ticket (slug) | Size | Paths allowed | After |
| --- | --- | --- | --- | --- | --- |
| T1 | `#223` | `dryf-t1-one-of` | S | `src/domain/one-of.ts` (new), `src/domain/__tests__/one-of.test.ts` (new), `src/domain/index.ts`, `src/domain/csv/csv-parse-helpers.ts`, `src/domain/recently-deleted/retention.ts`, `src/domain/entries/filter-address.ts`, `src/db/repositories/entry-row.ts`, `src/db/repositories/accounts-repository.ts`, `src/db/repositories/books-repository.ts`, `src/db/repositories/categories-repository.ts`, `src/db/repositories/filtered-entries.ts`, `src/db/repositories/recently-deleted-payload.ts`, `src/db/repositories/recently-deleted-row.ts`, `src/db/repositories/saved-titles-repository.ts`, `src/components/domain/entry-filter/EntryFilterBar.tsx` | — |
| T2 | `#224` | `dryf-t2-currency-lookup` | XS | `src/domain/money/currency-registry.ts`, `src/domain/money/__tests__/currency-registry.test.ts`, `src/components/domain/formatting-context.tsx`, `src/db/hooks/use-csv-export.ts`, `src/db/hooks/use-filtered-entries.ts`, `docs/ROADMAP.md` (rows `money` and `hooks/use-editor-session` only) | — |
| T3 | `#225` | `dryf-t3-editor-controls` | S | `src/shared/hooks/use-editor-session.ts`, `src/shared/hooks/__tests__/use-editor-session.test.tsx`, `src/features/accounts/hooks/use-account-editor.ts`, `src/features/books/hooks/use-book-editor.ts`, `src/features/categories/hooks/use-category-editor.ts`, `src/features/categories/hooks/use-saved-title-editor.ts` | — |
| T4 | `#226` | `dryf-t4-bulk-finish` | XS | `src/features/entries/hooks/use-bulk-flow.ts`, `src/features/entries/hooks/use-bulk-category.ts`, `src/features/entries/hooks/use-bulk-copy.ts`, `src/features/entries/hooks/use-bulk-move.ts`, `src/features/entries/__tests__/use-bulk-flow.test.tsx` | — |

T1–T4 run in parallel; their paths are disjoint. Only T1 edits `src/domain/index.ts`; nobody edits `src/db/index.ts` or `src/components/domain/index.ts`. The Book editor's `toggleArchive` rename (follow-up 4) is in T3, not T4, because T3 already owns `use-book-editor.ts`.

## 2. Rules for every ticket

- No behaviour change: same texts, toasts, Undo, save keys, statements, invalidated queries, focus and disabled states. Existing tests pass unchanged, except the test files this plan names per ticket.
- No helper takes a caller-mode flag. No alias of an old name is kept (no `export const currencyInfoOf = currencyLookup`).
- Layers (`eslint.config.js` POLICIES): `domain` → `domain` + `zod`; `shared` → `shared`; `db` → `db|domain|shared`; `domain-ui` → `domain-ui|ui|domain|shared`; features → `domain|db|shared|ui|domain-ui` + own folder. Every new import below was checked against them: `use-editor-session.ts` importing `useDiscardDialog` from `./use-discard-blocker` is `shared` → `shared`.
- `max-lines` 250 (600 tests); no `any`, `@ts-ignore`, `eslint-disable`; remove imports a change leaves unused.
- No `jscpd:ignore` marker is added, moved or removed. `npm run dupes` reports 0, then `npm run check` passes with zero errors and warnings.

## 3. Domain (T1, T2)

| File | Export (full signature) | Replaces / callers |
| --- | --- | --- |
| `src/domain/one-of.ts` (new, T1) | `/** The option equal to \`raw\`, or null: reads a stored or typed value as one of a fixed list. */ export function oneOf<T>(options: readonly T[], raw: unknown): T \| null`—`return options.find((option) => option === raw) ?? null;` | T1: the file-local `oneOf` in `entry-row.ts:109-111` (deleted; its five callers at `entry-row.ts:153-155,189,192` import the shared one from `@/domain`) and every inline lookup in §3.1. `raw: unknown` because `recently-deleted-payload.ts` reads `unknown` JSON and `retention.ts` compares numbers. |
| `src/domain/money/currency-registry.ts` (T2) | `currencyInfoOf` → `currencyLookup(registry: CurrencyRegistry): (code: CurrencyCode) => CurrencyInfo`, body unchanged (`:134-139`). Doc line becomes `/** A lookup into the registry; a code it lacks reads as a built-in one via \`currencyInfoFor\` (two decimals). */` | T2: `formatting-context.tsx:5,49`, `use-csv-export.ts:3,52`, `use-filtered-entries.ts:4,42` (import and call renamed, nothing else). `currencyInfoFor` keeps its name. |

`src/domain/index.ts` (T1): add `export * from './one-of';` between `./name-key` and `./recently-deleted/bundle` (A-Z). `one-of.ts` sits at the domain root next to `name-key.ts` and `result.ts`, which have no ROADMAP row, so `check:contract-map` needs no row change for T1.

`docs/ROADMAP.md` (T2): in the `money` row, replace `` `currencyInfoOf` `` with `` `currencyLookup` ``; in the Shared helpers row `hooks/use-editor-session`, change the list to ``(`useEditorSession`, `EditorSession`, `EditorSessionControls`: the in-flight write guard, saved flag, discard blocker, and the `controls` (`saving`, `cancel`, `discard`) every session editor spreads)`` and keep its `dry-sweep T6` cell. (T2 owns `docs/ROADMAP.md`; the plan check added this row edit.) Then `node scripts/check-domain-contract-map.mjs` must pass; do not touch `scripts/contract-map-baseline.json` unless it reports a stale entry (then regenerate with `--write-baseline`, never by hand).

### 3.1 T1 call sites, exactly

`oneOf` returns `null`, not `undefined`: every `=== undefined` check on the result becomes `=== null`. Each fallback stays at its call site.

| File:line (today) | Becomes |
| --- | --- |
| `src/db/repositories/accounts-repository.ts:37` | `return oneOf(ACCOUNT_TYPES, text) ?? 'other';` |
| `src/db/repositories/books-repository.ts:25` | `return oneOf(BOOK_KINDS, kind) ?? 'unknown';` |
| `src/db/repositories/categories-repository.ts:34-35` | `const kind = oneOf(CATEGORY_KINDS, row.kind);` / `if (!id.ok \|\| kind === null) return null;` |
| `src/db/repositories/categories-repository.ts:231-234` | `const kind = oneOf(ENTRY_KINDS, row.kind);` / `const direction = oneOf(ENTRY_DIRECTIONS, row.direction);` / `if (kind === null \|\| direction === null \|\| !amount.ok) return [];` |
| `src/db/repositories/filtered-entries.ts:137-140` | `const kind = oneOf(ENTRY_KINDS, row.kind);` / `const direction = oneOf(ENTRY_DIRECTIONS, row.direction);` / `if (!currency.ok \|\| !amount.ok \|\| kind === null \|\| direction === null) return [];` / `const categoryKind = oneOf(CATEGORY_KINDS, row.category_kind);` |
| `src/db/repositories/recently-deleted-payload.ts:97-98` | `const type = oneOf(ACCOUNT_TYPES, raw.type);` / `… type === null …` |
| `src/db/repositories/recently-deleted-payload.ts:119-120` | `const kind = oneOf(BOOK_KINDS, raw.kind);` / `… kind === null …` |
| `src/db/repositories/recently-deleted-payload.ts:139-140` | `const kind = oneOf(CATEGORY_KINDS, raw.kind);` / `… kind === null …` |
| `src/db/repositories/recently-deleted-payload.ts:164-165` | `const matchMode = oneOf(MATCH_MODES, raw.matchMode);` (drop the `MatchMode \| undefined` annotation; drop the `MatchMode` type import if now unused) / `… matchMode === null …` |
| `src/db/repositories/recently-deleted-row.ts:46-47` | `const itemTypeOf = (text: string): ItemType \| null => oneOf(ITEM_TYPES, text);` |
| `src/db/repositories/saved-titles-repository.ts:24` | `return oneOf(MATCH_MODES, text);` |
| `src/domain/csv/csv-parse-helpers.ts:131-132` | `const kind = oneOf(CATEGORY_KINDS, k);` / `if (kind !== null) return ok(kind);` (import `oneOf` from `'../one-of'`) |
| `src/domain/recently-deleted/retention.ts:13` | `return oneOf(RETENTION_CHOICES, days) ?? DEFAULT_RETENTION_DAYS;` (import from `'../one-of'`) |
| `src/components/domain/entry-filter/EntryFilterBar.tsx:150-151` | `const sort = oneOf(ENTRY_SORTS, value);` / `if (sort !== null) onChange({ ...filter, sort });` (add `oneOf` to the existing `@/domain` import) |
| `src/domain/entries/filter-address.ts:96-97` | `const sort = oneOf(ENTRY_SORTS, p.get('sort'));` / `if (sort !== null) out.sort = sort;` (import `oneOf` from `'../one-of'`; drop `type EntrySort` from the `./entry-filter` import at `:11` if now unused) |

Files in `src/db/` and `src/components/domain/` add `oneOf` to their existing `@/domain` import block (sorted position). Left as is, on purpose: `PeriodBar.tsx:56` (matches an object by its `kind` field) and `csv-parse-helpers.ts:226` (`REPEAT_UNITS.includes`, a yes/no check that keeps the raw text).

## 4. Shared (T3)

`src/shared/hooks/use-editor-session.ts`:

```ts
import { useDiscardBlocker, useDiscardDialog, type DiscardBlocker } from './use-discard-blocker';

/** The three controls every session editor hands its dialog, ready to spread. */
export interface EditorSessionControls {
  readonly saving: boolean;
  readonly cancel: () => void;
  readonly discard: ReturnType<typeof useDiscardDialog>;
}

export interface EditorSession {
  // busy, submitting, saved, blocker, run, cancel: unchanged
  /** `saving` = `busy`, `cancel` = `cancel`, `discard` waits for a write in flight. */
  readonly controls: EditorSessionControls;
}
```

In `useEditorSession`, after `cancel`: `const discard = useDiscardDialog(blocker, busy, submitting);` and return `{ busy, submitting, saved, blocker, run, cancel, controls: { saving: busy, cancel, discard } }`. `useDiscardDialog` is called unconditionally, once per render, as today in each editor. `EditorSessionControls` is structurally the `saving` / `cancel` / `discard` part of `EditorControls` (`components/domain/EditorDialog.tsx:15`); `shared` does not import it.

Code-review fix (code-review fix): `use-discard-blocker.ts` now exports `interface DiscardDialog` (`open`, `saving`, `keepEditing`, `discard`) and `useDiscardDialog` is annotated `: DiscardDialog`; `EditorSessionControls.discard` uses it instead of `ReturnType<typeof useDiscardDialog>`.

## 5. Features (T3, T4)

| File | Change |
| --- | --- |
| `use-book-editor.ts` (T3) | `:44` `const archive = useBookArchive(…)` → `const toggleArchive = useBookArchive(…)`; `:76` `run: archive` → `run: toggleArchive`. In the return, delete `saving: session.busy,` (`:72`), `cancel: session.cancel,` (`:83`) and `discard: useDiscardDialog(…),` (`:84`); add `...session.controls,` as the last property. Remove the `useDiscardDialog` import (`:3`). |
| `use-account-editor.ts` (T3) | Delete `saving: session.busy,` (`:147`), `cancel: session.cancel,` (`:167`) and `discard: useDiscardDialog(…),` (`:180`); add `...session.controls,` as the last property of the returned object. The nested `duplicate.cancel` (`:171`) is a different control and stays. Remove the `useDiscardDialog` import (`:21`). |
| `use-category-editor.ts` (T3) | Delete `saving: session.busy,` (`:120`), `cancel: session.cancel,` (`:146`), `discard: …` (`:147`); add `...session.controls,` last. Remove the import (`:3`). |
| `use-saved-title-editor.ts` (T3) | Delete `saving: session.busy,` (`:82`), `cancel: session.cancel,` (`:95`), `discard: …` (`:96`); add `...session.controls,` last. Remove the import (`:3`). `followDuplicate` stays. |
| `use-bulk-flow.ts` (T4) | `BulkFlow.run` → `finish` (`:24`), same type; doc comment `:30` says `` `finish` ``; implementation key `run:` → `finish:` (`:54`). |
| `use-bulk-category.ts` (T4) | `:47` `flow.run(` → `flow.finish(`. |
| `use-bulk-copy.ts` (T4) | Delete `const live = flow.live;` (`:29`); `:30` `planRows('copy', flow.live, accounts)`; `:33` `flow.open(livePlan, flow.live)`; `:49` `flow.run(` → `flow.finish(`. |
| `use-bulk-move.ts` (T4) | Delete `const live = flow.live;` (`:47`) and `const cancel = flow.cancel;` (`:61`); `:50` `flow.open(planRows(what, flow.live, accounts), { what, rows: flow.live })`; `:55` `flow.run(` → `flow.finish(`; `:85`, `:97` `onCancel: flow.cancel,`; `:102` `planRows('account', flow.live, accounts)`. |

Code-review fix (code-review fix): the four view-model files `account-editor-data.ts`, `book-editor-data.ts`, `saved-title-editor-data.ts` and `category-editor-data.ts` now `extends EditorSessionControls` and no longer declare `saving`, `cancel` or `discard` (the unused `useDiscardDialog` type imports are gone). In `src/db/repositories`, the pass-through wrappers `itemTypeOf` (`recently-deleted-row.ts`) and `toMode` (`saved-titles-repository.ts`) are inlined to `oneOf(ITEM_TYPES, …)` / `oneOf(MATCH_MODES, …)`. `EditorDialog.tsx`'s `EditorControls.discard` is left as is: it is typed from the `DiscardDialog` component props, not a copy of the hook shape.

Not changed: `use-entry-editor.ts:230` and `use-transfer-editor.ts:262` keep their own `useDiscardDialog` (their saving state is `saveEntry.isPending \|\| actions.copying` / `saveTransfer.isPending` with their own in-flight ref); `ManageCategoriesPage.tsx:17` (not an editor session); `EditorSession.run`; `use-book-archive.ts`; the view-model `*-data.ts` files (their `discard` types, `ReturnType<typeof useDiscardDialog>` or the inline `{ open, saving, keepEditing, discard }`, still match); the Book view-model field `archive.run`.

## 6. Test map

| AC | File | Covers |
| --- | --- | --- |
| T1 | `src/domain/__tests__/one-of.test.ts` (new) | Matching string → that option; unknown text → `null`; `''`, `null`, `undefined` → `null`; a number list (`[7, 15, 30]`) matches `15` and not `'15'`. Prior art: `name-key.test.ts`. |
| T1 | `src/db/__tests__/*repository*.test.ts`, `src/domain/csv/__tests__/*`, `src/domain/recently-deleted/__tests__/retention.test.ts`, `src/app/__tests__/RecentlyDeletedPage.test.tsx`, `EntriesFilter.test.tsx` (unchanged) | Same rows read, same rows skipped, same fallbacks |
| T2 | `src/domain/money/__tests__/currency-registry.test.ts` | Import and `describe('registryWithFallback and currencyLookup', …)` renamed; calls at `:143`, `:148` renamed; assertions unchanged |
| T3 | `src/shared/hooks/__tests__/use-editor-session.test.tsx` | The `react-router` mock returns `blockers.current` (default `{ state: 'unblocked', proceed: vi.fn(), reset: vi.fn() }`, reset in `beforeEach`) instead of a fixed object. New `it`s: (a) `controls.saving` is false, true while a write runs, false after it settles; (b) `controls.cancel` does nothing during a write and closes after, same as `cancel`; (c) with a blocked leave, `controls.discard.open` is true, `discard()` during a write does not call `proceed`, and after the write settles it does; (d) `keepEditing()` calls `reset`. Existing four `it`s unchanged. |
| T3 | `src/app/__tests__/Books.test.tsx`, `AccountEditor.test.tsx`, `CategoryEditor.test.tsx`, `CategoryArchive.test.tsx`, `SavedTitleEditor.test.tsx` (unchanged) | Editor flows, discard prompt, archive toggle |
| T4 | `src/features/entries/__tests__/use-bulk-flow.test.tsx` | `result.current.run(` → `result.current.finish(` at `:61`, `:72`, `:82`; test names that say `run` say `finish`; assertions unchanged |
| T4 | `src/app/__tests__/EntriesBulk*.test.tsx`, `EntryDuplicateCopy.test.tsx` (unchanged) | Bulk Category, Move, Copy flows, Undo |

## 7. Hand-off

- T1–T4 in parallel worktrees off `spec/dry-sweep-followups`.
- Per ticket, before merge, the reviewer runs `npm run check` and a grep that must return nothing: T1 `rg "_(KINDS|TYPES|MODES|DIRECTIONS|SORTS|CHOICES)\.find\(" src`; T2 `rg currencyInfoOf src docs/ROADMAP.md`; T3 `rg "useDiscardDialog" src/features/accounts/hooks src/features/books/hooks src/features/categories/hooks`; T4 `rg "flow\.run\(|const (live|cancel) = flow\." src`.
- Orchestrator merges `origin/master`, re-runs `npm run check`, ticks follow-ups 1, 2, 3, 4, 7 in `#213`, and opens one PR to `master` (`Part of #213`; the owner closes `#213`).

## 8. Owner decisions needed

- **Owner decision (2026-12-14):** `oneOf<T>(options: readonly T[], raw: unknown)` is accepted over the spec's `oneOf<T extends string>(…, raw: string | null | undefined)`, because `retention.ts` compares numbers and `recently-deleted-payload.ts` reads `unknown` JSON.

None. One scope note: the spec named about eight inline kind lookups; the code holds fifteen of the same shape (plan check added `filter-address.ts`) (Account type, Match Mode, Item Type, Entry direction, Entry sort, retention days as well). §3.1 covers all of them, since the spec says "every inline lookup".
