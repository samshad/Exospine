# Follow-up fixes before M5: build plan (#637)

Five faults, seven small tickets (T4 is split in three), all proven on `master` at 1aa57ef3. Branch: `spec/pre-m5-fixes`. Checked tests lie ready as `ticket-<T>-<name>` in `.tmp/oversee-pre-m5/probes/` (lead's checkout, not in Git), and each ticket that has them starts from its own; a `.mjs` there is a script that edits the existing test files. `ticket-T2-planned-section-b-RED.test.tsx.txt` is the one that is not used.

**Rules for every ticket.** Mend only the named fault. No new text on any screen. Each test has a name that states the wanted behaviour, and none calls `console.log`. Run targeted tests with `VITEST_MAX_WORKERS=8` in the environment; the full `npm run check` runs once per ticket, at its merge.

**Order.** T1, T2, T3, T4a, T4b, T4c, T5. T1, T2 and T3 share no path, tests included, so they can run at the same time. T4a, T4b and T4c run alone, one after the other; one worker may build T4a and T4b. T5 waits for T1 (`AppProviders.tsx`).

**Main chunk.** 629.64 kB now; the limit is 633.17 kB (623.17 + 10). T1 adds about 0.07 kB, measured with T1, T2 and T3 together (629.71 kB); T5 0.84 kB (measured: 630.48 kB with it alone); T2, T3 and T4 next to nothing. No ticket adds a module to `scripts/main-modules-baseline.json`.

## T1. Reads and saves never wait for a connection (#577)

**Change**

| Where | Now | After |
| --- | --- | --- |
| `src/db/hooks/query-client.ts` (new) | none | `newQueryClient(): QueryClient`, with `defaultOptions: { queries: { retry: false, networkMode: 'always' }, mutations: { networkMode: 'always' } }`. Its comment says: the data is local; a later network call (Drive sync) sets `networkMode: 'online'` itself |
| `src/db/index.ts` |  | exports `newQueryClient` |
| `AppProviders` (`src/app/providers/AppProviders.tsx`) | `useState(() => new QueryClient(...))` | `useState(newQueryClient)`, from `@/db` |
| `wrapperFor(database, queryClient?)` (`src/db/testing/query-wrapper.tsx`) | default `new QueryClient(...)` | default `newQueryClient()`; same signature |

The other test clients stay. The refresh after a save needs no code of its own: once queries are `'always'`, the re-read after a write runs offline too.

**Paths.** The four files above, `docs/ROADMAP.md` (name `newQueryClient` beside `wrapperFor`), `src/app/__tests__/offline-save.test.tsx` (new), `src/db/__tests__/query-client.test.tsx` (new). Granted: `src/db/`.

**Tests** (checked: `ticket-T1-*`; all fail before the fix)

| File | Test | Break that turns it red |
| --- | --- | --- |
| `offline-save.test.tsx` | Connection drops with the editor open, then Save: one row is stored and the dialog closes, still offline | drop the `mutations` key |
| same | The same save, app unmounted while offline: the row is there | drop the `mutations` key |
| same | Accounts opened for the first time offline shows "Cash" | drop the `queries` mode |
| `query-client.test.tsx` | `useCreateGoal`, `useDeleteGoal`, `useSaveEntry` and `useSetDevicePreference` finish offline | drop the `mutations` key |
| same | **A save running when the connection drops refreshes the list**: `useGoals` holds the new Goal (`toHaveLength(1)`) | drop the `queries` mode |

- `onlineManager.setOnline(true)` stands in `afterEach`; every wait is a `waitFor`.
- `query-client.test.tsx` calls `wrapperFor(database)` with no client, so it tests the real maker. It opens its database as `goal-write-hooks.test.tsx:25` does, since a db test may not import `src/app/`.
- No existing test changes its expected value.

**Walk** (production build: `npm run build`, then `npx vite preview --port 4173 --strictPort`; at 1280, 360 and 320 px)

1. Finish the first run, reload once, and wait until `navigator.serviceWorker.controller` is set.
2. Open New Entry and fill it. Go offline. Save: the dialog closes and the Entry is in the list.
3. **Still offline, do a real reload:** the Entry is still there.
4. Still offline, open Accounts, then add one more Entry. Go online: each Entry is there once.

**Size:** 7 files.

## T2. A copy is saved to the Book its form shows (#607)

**Change**

| Where | Now | After |
| --- | --- | --- |
| `buildEntryFromForm(form, ctx, patch)` (`src/features/entries/model/entry-form.ts:148`) | works the Book out again for a new Entry | same signature; always saves `form.bookId`, in both places that set it |
| `buildLoanRowFromForm(form, ctx, patch, newBook)` (`model/entry-loan-form.ts:38`) | takes a `newBook` function | `(form, ctx, patch)`; the new row takes `form.bookId` |
| `withAccount(form, account, ctx)` (`model/entry-form-edits.ts:66`) | `ctx: Pick<EntryBuildContext, 'books' \| 'viewedBook' \| 'stored'>` | `ctx: Pick<EntryBuildContext, 'accounts' \| 'books' \| 'viewedBook' \| 'stored'> & { copy: Entry \| null }`. After today's early return: when `copy` is set and `keepsStoredBook(copy, account, accounts)` is true, the Book is `copy.bookId`; else `newEntryBook(...)` as today |
| `createFormActions(input)` (`hooks/form-actions.ts:50`) |  | `FormActionsInput` gains `copy: Entry \| null`, handed to `withAccount` with `accounts` |
| `useEntryEditor` (`hooks/use-entry-editor.ts:154`) |  | passes `copy: duplicateSource`. To stay under the 250-line cap, `const seed = startSlices(opening)` (used once) goes, and `useSectionWiring` gets `seed: startSlices(opening)` |
| `duplicateEntry(entry, ctx)` (`src/domain/entries/entry-copy.ts:56`) | `ctx: { newId, today, now, accounts }` | `ctx` gains `books: readonly Book[]` and `viewedBook: Book \| undefined`. When the source's Book is archived, the copy's `bookId` is `bookForNewEntry` of the source's Account; else it stays |
| `useEntryActions` (`hooks/use-entry-actions.ts:93`) |  | passes `books` and `viewedBook` |

`keepsStoredBook` (`src/domain/entries/transfer.ts:156`) exists and calls `bookFollowsAccountMove`. It always compares with the copy as it began, so going through a third Account and back changes nothing. A saved Entry keeps its Book on an Account change, as today. A saved Standard Entry that gets a Loan link now also saves the Book shown (the same line). A Transfer copy stays as it is.

**Cases** (Chequing and Savings: Home; Shopbank: Shop; Sidebank: Side; Nobook, Nobooktwo: no default; all Books in view)

| # | Case | Shown and saved |
| --- | --- | --- |
| 1 | Copy of a Shop Entry on Chequing, untouched | Shop |
| 2 | The same from a waiting Entry | Shop |
| 3 | The same with a Loan link added | Shop |
| 4 | Source Book archived, on Chequing / on Shopbank | Home / Shop |
| 5 | Book was the old default: Home on Chequing, to Shopbank | Shop |
| 6 | Book was the old default: Shop on Shopbank, to Nobook | Home |
| 7 | Picked by hand: Shop on Chequing, to Sidebank or to Nobook | Shop |
| 8 | No default before: Shop on Nobook, to Sidebank | Side |
| 9 | No default on either side: Shop on Nobook, to Nobooktwo | Shop |
| 10 | Side picked on the copy itself, then the Account changed to Shopbank | Side |
| 11 | Case 1 with "Save & add another": the first save, then the next form | Shop, then Shop |
| 12 | Case 11, then the Account changed to Sidebank (**the copy's rule still holds**) | Shop |
| 13 | Copy of a Home Entry on Chequing, "Save & add another", then Sidebank | Side |
| 14 | Plain new Entry on Chequing, to Shopbank, to Nobook (unchanged) | Shop, then Home |

**Paths.** The seven files above; `src/domain/entries/__tests__/entry-copy.test.ts` and `loan-rows-refused.test.ts`; `src/features/entries/__tests__/entry-form-edits.test.ts`; `src/app/__tests__/EntryDuplicateBook.test.tsx` (new). Granted: `src/domain/entries/entry-copy.ts` and those two domain tests.

**Tests**

| File | Test | Break that turns it red |
| --- | --- | --- |
| `EntryDuplicateBook.test.tsx` | Cases 1 to 14. Each compares shown **and** saved with the Book named in the table | 1, 2, 3, 7, 9, 11, 12: work the Book out again at save. 7, 9, 12: drop the `keepsStoredBook` call. 4: drop the archived branch. 5, 6, 8, 13: always keep the copy's Book. 10: drop `bookPickedByHand` from the early return |
| same | Sections agree with the save: Tax on with default rate HST, a Manual Budget in Shop, copy of an untaxed Shop Entry on Chequing. The Budget can be picked, and the row has `book_id` Shop and that Budget | work the Book out again at save |
| same | HST picked on the untouched copy is saved with the Book shown: `book_id` Shop and rate HST | work the Book out again at save |
| `entry-copy.test.ts` | An archived source Book gives the Account's default Book, else the viewed Book, else Home; an active one stays | drop the archived branch |

- Checked: `ticket-T2-EntryDuplicateBook.test.tsx` and `ticket-T2-EntryDuplicateBookSections.test.tsx`; put both in the one file. Leave out "keeps the tax of its source …": it cannot go red, since a Book picked by hand was always saved. A copy of an untaxed Entry stays on "No tax" (ADR 0040), so do not change the tax rule.
- Seeds for the two section tests: `helpers/tax-entry-seed.ts` (`taxSeed`, `HST`, `openTax`) and `testBudget({ kind: 'manual', bookId })`. `openTax().rows()` reads neither `book_id` nor `manual_budget_id`, so these tests read the row with their own query.

**Existing tests that change** (seen in a trial run of this change over the Entry, Loan and domain tests; nothing else moved)

- `entry-form-edits.test.ts:144-148`: a form that holds Home, built with Shop in view, gave `shop`; now it gives `HOME_BOOK_ID`, the Book of the form. Add `expect(newEntryBook(cash, [shop], shop)).toBe(shop.id)` so the viewed-Book rule stays tested. Its three `withAccount` calls (lines 152, 165, 172) gain `copy: null`; their values stay.
- `entry-copy.test.ts` (lines 59, 94, 145) and `loan-rows-refused.test.ts:31`: the `ctx` gains `books: []` and `viewedBook: undefined`; their values stay.

**Walk** (1280, 360 and 320 px): with a Business Book "Shop", save an Expense on a Home Account with Shop picked by hand. Duplicate it: the form says Shop. Change the Account to one with another default: it still says Shop. Save, open the copy: Shop. Archive Shop, duplicate the first Entry: the form says Home, and so does the saved copy.

**Size:** 11 files.

## T3. A bank file's rows take their Account's Book (M44-24)

**Change** (all in `src/domain/csv/`)

| Where | Now | After |
| --- | --- | --- |
| `ParsedImportRow.bookName` (`csv-parse-row.ts:56`) | `string` | `string \| null`; null means "a bank file, which names no Book". Line 196: `format === 'bank' ? null : isHomeKeyword ? 'Home' : rawBook` |
| `resolveBooksForRows(rows, existingBooks, generateId)` (`csv-import-match.ts:83`) | an entry for every row | same signature; a row with `bookName === null` gets no entry in `bookByRow` |
| `bookOfRow(named: Book \| undefined, account: Account, books: readonly Book[]): { id: BookId; isArchived: boolean }` (`csv-row-book.ts`, new) | none | `named` when there is one; else `bookForNewEntry` with the Account's default Book and `viewedBook: undefined`, `isArchived: false` |
| `PlanBase` (`csv-import-types.ts`) |  | gains `existingBooks: readonly Book[]`; `buildImportPlan` (`csv-import-plan.ts:121`) fills it |
| `materializePlan(base, overrides)` (`csv-import-materialize.ts:150`) | reads the Book from `bookByRow` | same signature; calls `bookOfRow` after the final Account is known. The `!book` part of the guard goes |

- v1 and pre-v1 rows never have null, so they stay as they are: an empty Book there reads as Home.
- An Account made by the import has no default Book, so its rows go to Home. An archived default Book is not used.
- **The 250-line cap** counts no blank or comment lines. After the change (measured): `csv-parse-row.ts` 230, `csv-import-materialize.ts` 236, `csv-import-match.ts` 229. No code has to move.

**Paths.** The five files above that exist, `csv-row-book.ts` (new), `src/domain/csv/__tests__/csv-import-book.test.ts` (new), `src/app/__tests__/csv-import-book.test.tsx` (new). Granted: `src/domain/csv/`.

**Tests**

| File | Test | Break that turns it red |
| --- | --- | --- |
| `csv-import-book.test.ts` | A bank row takes the default Book of its Account | give bank rows the name "Home" |
| same | The Account changed in the Import Check: the new one's Book (four tests) | choose the Book before the overrides |
| same | One file, three Accounts: Shop, Studio, Home | give bank rows the name "Home" |
| same | A new Account, and an archived default Book: Home | use the default Book without its archived check (the second one) |
| same | **v1 and pre-v1 stay:** no Book column, an empty cell and "Home" all give Home on a Shop Account; there, "Studio" gives Studio | return null for every format |
| same | v1 Transfer halves with no Book, an empty cell or "Home": Home | the same |
| `csv-import-book.test.tsx` | A bank row on a Business Account, dated in a filed quarter, brings up the filed-return question, and nothing is stored yet | give bank rows the name "Home" |

- Checked: `ticket-T3-csv-import-book.test.ts` and, for the last row, `ticket-T3-csv-import-book-app.test.tsx`. **Correct one test first:** '"Shop" written gives Shop' becomes "Studio" gives Studio, still on the Shop Account, since Shop is its default too. "An exported Home Entry on a Shop Account comes back in Home" stays. A Book named "Business" is a new find: no test here.
- No existing test changes its expected value (seen in a trial run of the CSV and import tests).

**Walk** (1280, 360 and 320 px): give an Account a Business Book as its default. Import a two-row bank file and choose that Account in the Import Check: both Entries show that Book. Import another bank file onto a Home Account: Home. With a filed quarter, import a bank row dated in it: the question comes up.

**Size:** 8 files.

## T4a and T4b. One test helper for signed money text (no change on any screen)

**Change:** `src/test/money-text.ts` (new, in T4a). It never calls the app's formatter, or the tests would prove nothing.

- `moneyText(readable: string): string` is `readable.replace(/[+\u2212](?=\p{Sc})/gu, (sign) => sign + AFTER_SIGN)`. In T4a `const AFTER_SIGN = ''`, so every text stays byte for byte the same.
- `moneyMatch(readable: string): RegExp` finds "holds this money text": `moneyText(readable)` with its special characters escaped.

Every expected text with a sign before a symbol goes through `moneyText('−$80.00 CAD')`; a regex of plain text (`/−\$12\.00 CAD/`) becomes `moneyMatch('−$12.00 CAD')`. Search each file for the sign; do not rely on line numbers. No assertion gets looser. The special forms:

| Ticket, file | Now | After |
| --- | --- | --- |
| T4a `AccountStartingBalance:49` | `/-\$?250\.00\|\u2212\$?250\.00/` | `moneyMatch('−$250.00 CAD')` (stricter) |
| T4a `EntriesList:156` (absent) | `not.toHaveTextContent('+$25.00')` | `not.toHaveTextContent(moneyText('+$25.00'))` |
| T4a `EntryRow:86` (absent) | `/[+−-]\$/` | `/[+−-]\u2060?\$/`, no helper: it finds a sign with or without the character |
| T4b `custom-report-compare:93` | `/^[−-]\$7\.00 CAD$/` | `toBe(moneyText('−$7.00 CAD'))` (stricter) |
| T4b `custom-report-compare:257` | `/^\+\$.*USD$/` | the same regex with `moneyMatch('+$').source` for its start |
| T4b `reports-ledger-tax`, `cells(...)` | `${text} CAD` | `${moneyText(text)} CAD`, in the function only |

**Paths** (`src/app/__tests__/` unless a folder is given)

- **T4a (16):** the helper; `AccountDetails`, `AccountDetailsCustom`, `AccountDetailsCycle`, `AccountDetailsEntries`, `AccountStartingBalance`, `AccountStatsRefresh`, `CorrectBalance`, `EntriesFilter`, `EntriesList`, `EntryEditor`, `EntryEditorFull`, `LevelMove`; `src/components/domain/__tests__/EntryRow`; `src/domain/money/__tests__/formatting-settings` and `money-display`. Granted: those two domain tests.
- **T4b (16):** `BudgetTrajectory`, `custom-report-compare`, `overview-balances`, `overview-cash-flow`, `overview-live`, `overview-recent`, `reports-account-year`, `reports-account-year-states`, `reports-ledger-tax`, `reports-ledger-taxed-only`, `reports-summary`, `reports-summary-waiting`, `tax-report-breakdowns`, `tax-report-figures`; `src/features/reports/__tests__/taxed-entry-row` and `use-taxed-entries`.

**Proof of the list.** The whole suite ran with only the character added: 59 tests in 30 files failed, exactly the files above without `EntryRow` and the helper. A separate search for absent-checks (`not.`, `queryBy`, `queryAllBy`, `toBeNull`) with a sign beside a symbol found only the two marked "absent". Then T4a, T4b and T4c ran together as throwaway code: helper alone 327 of 327, with the character 7579 of 7579. `e2e/release-smoke.spec.ts` reads only `$12.34`, with no sign: no change.

**Tests:** no new one. **Break for the reviewer:** set `AFTER_SIGN` to `'x'`: each file turns red, except `EntryRow`. **Walk:** none. **Size:** 16 files each.

## T4c. A sign never stands alone on a line (M44-44, #527)

| Where | Now | After |
| --- | --- | --- |
| `src/domain/money/sign-joiner.ts` (new), exported by `src/domain/index.ts` | none | `SIGN_JOINER = '\u2060'` and `withoutSignJoiner(text: string): string`, which removes every one |
| `assembleMoneyText` (`src/domain/money/money-symbol.ts:35`) | `−$12.00 CAD` | same signature; `\u2212\u2060$12.00 CAD` and `+\u2060$12.00 CAD`. Nothing is added without a sign, without a symbol, or with the symbol after the number |
| `parseCsvAmount` (`src/domain/csv/csv-amount.ts:150`) | `raw.trim()` | `withoutSignJoiner(raw).trim()` |
| `parseSearch` (`src/domain/entries/entry-search.ts`) | `tokenise(text)` | `tokenise(withoutSignJoiner(text))`; the amount term needs it |
| `foldText` (`src/domain/text/fold.ts`) | `s.normalize('NFD')…` | `withoutSignJoiner(s).normalize('NFD')…`: stored and searched text are both clean, in SQL (`fold`, also the sort by title) and in memory |
| `EquivalentField` (`src/features/entries/components/EquivalentField.tsx:56`), and the title's `onChange` in `TransferFields.tsx` (same folder) and `src/features/accounts/components/CorrectBalanceView.tsx` | `event.target.value` | `withoutSignJoiner(event.target.value)` |
| `NoteField` (`src/components/domain/NoteField.tsx`), used by the Entry, the Transfer and the tax filing dialog | `onChange(event.target.value)` | `onChange(withoutSignJoiner(event.target.value))` |
| `changeTitle` (`src/features/entries/hooks/form-actions.ts`), typed titles and picked suggestions | uses `title` as it comes | clean first; the clean title goes into both `withTitle(...)`, which picks the Category, and `change({ title })` |
| `AFTER_SIGN` (`src/test/money-text.ts`) | `''` | `'\u2060'`, written out, not imported |

**Paths (20 files, the cap).** The twelve files above; `docs/ROADMAP.md` (`withoutSignJoiner` in the `money` row, or `check:contract-map` fails); `money-display.test.ts`, `csv-amount-date.test.ts`, `entry-search.test.ts`, `entry-filter.test.ts`, `fold.test.ts` in their domain folders; `EntryEquivalent.test.tsx` and `pasted-amount.test.tsx` (new) in `src/app/__tests__/`. Granted: `src/domain/money/`, `src/domain/text/`, `csv-amount.ts`, `entry-search.ts`, `index.ts` and those domain tests. No other test changes. `AmountInput` already drops the character. No amount, and no title or note typed in the app, puts it into a CSV export; a name or an imported title can. **Known limit, no code; the pull request names it.** A name (Account, Book, Budget, Category, Saved Title and so on) or an imported title may still hold a pasted character. The Entries search finds it all the same. The Category searches, Watch Categories, the Saved Titles page and the title suggestions do not use `foldText`: there, clean text does not find it.

**Tests** (checked: `ticket-T4c-sign-joiner.mjs` and `ticket-T4c-fold.mjs` add to existing files; `ticket-T4c-pasted-amount.test.tsx` is the new one)

| File | Test | Break that turns it red |
| --- | --- | --- |
| `money-display.test.ts` | Exact texts, written out: `'\u2212\u2060$12.00 CAD'`; `'+\u2060$2,500.00 USD'` with `plusSign`; no U+2060 in `$12.00 CAD`, in `−12.00 XYZ` (no symbol) and with `symbolFirst: false` | drop the joiner; add it always |
| `csv-amount-date.test.ts`, `entry-search.test.ts` | `'\u2212\u2060$40.00'` with default USD reads as 4000, negative; `parse('\u2212\u2060$12.50')` equals `parse('\u2212$12.50')` | drop the call in `parseCsvAmount`; in `parseSearch` |
| `EntryEquivalent.test.tsx` | Pasting `'\u2212\u2060$7.25'` leaves `'\u2212$7.25'` in the field (still refused at save, as today) | drop the call |
| `fold.test.ts`; `entry-filter.test.ts` (search in memory); `pasted-amount.test.tsx` (search in SQL) | `foldText` is equal with and without U+2060; clean text finds a stored title that holds it, and in memory a note too. The Entry's own amount is 10.00, so only the text can match | drop the call in `foldText`: all three |
| `pasted-amount.test.tsx` | `Refund \u2212\u2060$12.50` pasted into the title and note of an Entry and of a Transfer, and the title of Correct balance, and picked as a suggestion: stored without U+2060. The Entry's title also picks its Category, and the same paste finds the Entry by title and by note | drop the call in each of the four handlers; give `withTitle` the uncleaned title |

**Walk** (360 and 320 px, then 1280): on a USD Account opened at −$12,345.67, "Opened 2026 at …" and "YTD change …" in the Account year report, and a plus total such as +€1,200.00 in the Monthly Ledger: no sign stands alone at a line's end. Copy a signed amount without its code from a row and paste it into the Entries search: the Entry is found. Paste a shown amount into the title of an Entry with another amount, save, and search with the same paste: it is found. The pull request says that only one font on Windows was tried. The currency code alone on a line stays out.

## T5. A second press on the saving spot does nothing (M44-36, M44-23)

**Change** (from `trial-guard.patch`; leave out its line marked "Trial log only" and its test file, which the checked tests replace)

| Where | Now | After |
| --- | --- | --- |
| `src/shared/lib/second-press.ts` (new) | none | `SECOND_PRESS_MS = 500`, `SECOND_PRESS_PX = 24` (named here only, to try on a real phone later), `guardSecondPress(): void`, `watchPresses(target: Window): () => void` |
| `src/shared/hooks/use-second-press-guard.ts` (new), called once in `AppProviders` | none | `useSecondPressGuard(): void`, one effect that calls `watchPresses(window)` |
| `run` in `src/shared/hooks/use-editor-session.ts:59,65` | `onClose()` | then `guardSecondPress()`, for 'before' and 'after'. A failed or `stay-open` save does not call it |
| `use-loan-payment.ts:95`, `use-loan-forgive.ts:61` (`features/goals-loans/hooks/`) | `onClose()` | then `guardSecondPress()` |
| `src/features/reports/hooks/use-save-report.ts:46` | `setOpen(null)` under `'created'` | then `guardSecondPress()`; not in `onCancel` |
| `src/features/settings/hooks/use-formatting-page.ts:135` and `onSaveCustomCurrency` | closes the dialog in `.then` | then `guardSecondPress()`, in both; not at line 186 |
| `src/features/tax/FilingSection.tsx` | draws `PressCover` | without `coverIsUp`, `uncover` and `PressCover`; `returnFocus` keeps the rest. Deleted: `components/PressCover.tsx`, and `press-cover` with its keyframes and comment in `src/app/styles/globals.css`; `press-guard` stays |

- A press within 24 px of the last click, within 500 ms of the close, is stopped whole (pointer, mouse, click). A save by keyboard arms nothing. Scroll and wheel are not touched.
- The limit-mode switch (`use-category-limits.ts:107`) is on the page and closes no dialog: no call. No other `stay-open` caller gets one.

**Paths.** The eleven files above; `docs/ROADMAP.md` (names `guardSecondPress` and `useSecondPressGuard`); `src/test/press-at.ts` (new); `src/shared/hooks/__tests__/use-second-press-guard.test.tsx` (new); in `src/app/__tests__/`: `second-press.test.tsx` (new), `tax-filing-edit.test.tsx`, `tax-filing-mark.test.tsx`. No locked area.

**Tests.** jsdom stamps events with the date, and user-event clicks at (0, 0), so the guard never acts in the existing tests: they cannot prove it harmless; the walk does. `press-at.ts` (checked: `ticket-T5-press-at.ts`) has `pressAt(element, x, y)`, one whole press, and `pressPart`, one event of it, which returns false when its default was prevented; both set `timeStamp` to `performance.now()`. The other checked files are `ticket-T5-guard.test.tsx` (ten tests), `ticket-T5-second-press.test.tsx` and `ticket-T5-tax-page.mjs`.

| File | Test | Break that turns it red |
| --- | --- | --- |
| `use-second-press-guard.test.tsx` | Eight tests. (1) 24 px stopped and 25 px let through ('after'); (2) 'before'; (3) a failed save and (4) a `stay-open` save let the next press through; (5) a slow save with a press elsewhere before the close: the 500 ms run from the close, at the last press; (6) a 700 ms save with no press between: the second press on the saving spot is stopped; (7) a save by a key alone and (8) by a click with `detail` 0 alone (assistive technology) stop nothing | 1: drop the call in 'after'. 2: drop it in 'before'. 3: call it on failure. 4: call it for every `close`. 6: start the time at the press. 7: keep the place on a key. 8: keep it on a click with `detail` 0. 5 has no break of its own |
| same | A slow tap that starts inside the 500 ms and ends after them is stopped whole, and **every stopped part has its default prevented** (`pressPart` returns false) | drop `stopping` |
| same | A press that starts near and is cancelled (`pointercancel`) does not block the next one, after the 500 ms | set `stopping` only to true, never back |
| `second-press.test.tsx` | Pay, Forgive, Save Report, Custom Currency, Custom Separator: after the save closes the dialog, `pressAt` on the same spot of a button behind it does nothing. Forgive presses "Lend more" (its own button goes once the Loan is settled); Save Report runs at 360 px, where "Filters" opens a dialog; wait 50 ms before "no dialog", since some dialogs load late | drop that hook's call (one row each) |

**Existing tests that change:** four, in two files. Seen in a trial run with the guard in and `PressCover` out over `src/app`, `src/shared` and the goals-loans, reports, settings, tax and budgets features (3180 of 3184 passed; lint and types clean); run the same set before the merge check. Every assertion on `.press-cover` goes; those on focus stay, but a press never moves the focus in jsdom: the slow-tap row and walk step 3 prove that part.

- `tax-filing-edit.test.tsx`, "covers the window after "Save Changes" …": saves with `pressAt`; then `pressAt` on the same spot of "Edit Filing" opens no dialog and the focus stays on that button; 25 px away it opens. In the Cancel, Escape and close test only the `cover()` line goes.
- `tax-filing-mark.test.tsx`: "covers the window after a save …" becomes the same check after "Mark Filed", with the focus on the heading; its Cancel, Escape and close part keeps the focus lines. "keeps the focus through a press on the cover …" and "takes the cover away at the next opening" are deleted with `PressCover`; the helpers `cover` and `save` go.

**Walk** (1280, 360 and 320 px, mouse and tap)

1. Double press Save (new and edited Entry, Category), a Goal contribution, Pay on a Borrowed Loan, Forgive, Save Report, Custom Currency, Custom Separator: one save, and nothing behind opens.
2. Quick real work: Save, then at once "New Entry": it opens. "Save & add another" twice: both Entries are stored.
3. Tax page: double press "Mark Filed", then "Save Changes": no dialog opens, and `document.activeElement` is the heading, then "Edit Filing". If the focus is lost, let `pointerdown` pass without `preventDefault` (still stop its propagation), so that the stopped `mousedown` keeps the focus; then run `use-second-press-guard.test.tsx` again, whose `pointerdown` line then expects true.

**Size:** 17 files. The pull request lists what was not tried: a quick double tap on a real phone (Orca's tap holds the finger 0.6 to 0.9 s) and a touch scroll right after a save.

**Open questions:** None.
