# Ready-made Categories: build plan

Issue #967. What a person sees, with rules R1 to R37 and every new text: [`ready-made-categories-spec.md`](ready-made-categories-spec.md). Drafts that land after the merge: `.tmp/967/adr-draft.md`, `.tmp/967/glossary-draft.md`. No migration, no new column, no change to Backup format v1.

"New" marks a file or name that does not exist yet. All else was read on `dev` at `bf684d79`, which contains `origin/master` at `052870bd`.

## 1. Pull requests, tickets and order

| PR | Branch | What a person notices | Merged by |
| --- | --- | --- | --- |
| 1 | `spec/ready-made-categories-1` | Search, pictures and better first choices, with today's Categories | Boss Man or the bot |
| 2 | `spec/ready-made-categories-2` | The full list for new people; "Suggested categories" | Boss Man or the bot |
| 3 | `spec/category-same-name-join` | Nothing until Sync is offered | **Owner** (saved data is rewritten) |

PR 1 starts after #970, which makes the room in the main file.

| Ticket | Concern | Lead | After | Rules |
| --- | --- | --- | --- | --- |
| **PR 1** |  |  |  |  |
| A1 | The list as code, and the search | `lead-core-data` | #970 | R2 to R4, R11, R12 |
| A2 | The read of used Categories | `lead-core-data` | none | R13, R22 |
| A3 | First choices, business rule, pictures: pure rules | `lead-core-data` | A1, A2 | R13, R14, R17, R22, R23 |
| F1a | The search part and the pictures | `lead-frontend-ux` | A3 | R5, R7 to R10, R12, R17 |
| F1b | The shared picker, with its calls | `lead-frontend-ux` | F1a | R1, R6, R13 to R16, R18, R22 |
| QF1 | Type errors in two test files after F1b | `lead-qa-verification` | F1b | none |
| F2a | Entry form | `lead-frontend-ux` | QF1 | R6, R16, R23 |
| F2b | Bulk change | `lead-frontend-ux` | QF1 | R6, R22 |
| F3a | Loan editor and Loan payment | `lead-frontend-ux` | QF1 | R18 |
| F3b | Forgive and recurring contribution | `lead-frontend-ux` | QF1 | R18 |
| F4a | Filters | `lead-frontend-ux` | QF1 | R19, R22 |
| F4b | Summary chips | `lead-frontend-ux` | QF1 | R21 |
| F5 | Budgets: scope, limits, watch list | `lead-frontend-ux` | QF1 | R19, R20, R22 |
| F6 | Saved Titles and Merge | `lead-frontend-ux` | QF1 | R1, R19, R22 |
| QA1 | Blind tests of A1 to A3 | `lead-qa-verification` | A3 | as there |
| QA2 | Blind tests of the picker, Entry form, bulk, Loans | `lead-qa-verification` | F2a, F2b, F3a, F3b | as there |
| QA3 | Blind tests of F4a to F6 | `lead-qa-verification` | F4a, F4b, F5, F6 | as there |
| QA4 | Browser walk of PR 1 | `lead-qa-verification` | QA2, QA3 | all of Part 1 |
| R1 | Reviews and pull request | `lead-release-security` | QA4 |  |
| **PR 2** |  |  |  |  |
| B1 | First join by fixed ids | `lead-core-data` | PR 1 | R36 |
| B2 | Large-deletion Brake | `lead-core-data` | B1 | R37 |
| B3 | Suggested Categories: what is missing, the write, the hook | `lead-core-data` | PR 1 | R27 to R32 |
| G1 | Suggested Categories: the page | `lead-frontend-ux` | B3 | R26 to R31 |
| G2 | The Categories page with a long list | `lead-frontend-ux` | G1 | R33 |
| G3 | The note against a Loan payment entered twice | `lead-frontend-ux` | PR 1 | R34 |
| QA5 | Test set-up: people from before and new people | `lead-qa-verification` | PR 1 | none |
| B4 | The full list goes live; CSV names | `lead-core-data` | B2, G2, G3, QA5 | R24, R25, R35 |
| QA6 | Blind tests of B1, B2, with two Devices | `lead-qa-verification` | B2 | R36, R37 |
| QA7 | Blind tests of B3, B4, G1 to G3; older Backup | `lead-qa-verification` | B4 | as there |
| QA8 | Browser walk of PR 2, 261 phrases, speed | `lead-qa-verification` | QA6, QA7 | all |
| R2 | Reviews and pull request | `lead-release-security` | QA8 |  |
| **PR 3** |  |  |  |  |
| S1 | Same name, or another place, at the first join | `lead-core-data` | PR 2 | §11 |
| QS1 | Blind tests of S1, with three Devices | `lead-qa-verification` | S1 | §11 |
| R3 | Reviews and pull request; the Owner merges | `lead-release-security` | QS1 |  |

Side by side: A1 and A2; F2a to F6 (no shared file); B1, B3, G3 and QA5. Builders write no tests. Every ticket has at most 12 files; only F1b has that many, and nine of them are one-line calls. `SIGN_IN_OFFERED` is false, so no Device of a real person can join before PR 2 is out, and none can join with a build that knows only the 12 ids.

**Room in the main file.** #970 leaves it at about 544 kB, and the build fails above 570.

| Ticket | Adds to the main file | Why |
| --- | --- | --- |
| A1, B3, B4 | 0 kB | Loaded on first use (§2) |
| A2 | up to 0.5 kB | The hook; the query is loaded on first use |
| A3, F1a, F1b | 0 to 5 kB | 0 when `CategoryPicker` is outside the main file. Not proven: no build was run. F1a measures first |
| F2a to F6 | up to 2 kB | Only if a changed part is in the main file |
| B1, B2 | 0 kB | The ids load with Sync (§6) |
| G1 to G3 | up to 2 kB | One lazy route, one button |

Estimates, not measured. Each ticket reports the number that `npm run build:strict` prints. Part 1 above 8 kB or Part 2 above 4 kB: stop and report. `scripts/main-modules-baseline.json` and the limit are not raised.

## 2. A1: the list and the search

**New `src/domain/categories/ready-made/`**, not exported from `src/domain/index.ts`. Importers use the deep path, as `db/sync/join.ts` does for `first-join`.

- `expense-daily.ts` (rows 1 to 8), `expense-life.ts` (9 to 16), `expense-rest.ts` (17 to 22), `income.ts`: four files, since one would pass 250 lines. Content: exactly `ready-made-categories-list.json`, in its order.
- `list.ts`: `READY_MADE: readonly ReadyMadeCategory[]` with `id`, `name`, `kind`, `icon`, `words`, `subs: { id, name, words }[]`. `sortOrder` is the place in the list, from 0 within a Kind, and from 0 under each Category.
- `search.ts`: `searchCategories(categories, text, { kind, hidden })` gives `{ category, parent }[]`, best first. `hidden` is a set of main ids left out with their Subcategories (§4).
- `stand-ins.ts`: the four pairs of R11, and `notSure(categories, kind, level)`.

`STARTER_CATEGORIES` stays as it is: the 12 as they were first made.

**Rules of the search.** The trial code is `.tmp/967/proto/search.mjs`. It is a model, not code to copy; three things differ: letters of every alphabet count (`\p{L}\p{N}`, not `a-z`), a single letter finds names that begin with it, and the step "contains".

1. Fold with `foldText` (`src/domain/text/fold.ts`), drop apostrophes, split at all other signs, leave out the small words (and, or, the, a, of, for, to, in, my, on) unless nothing else is left, and make a simple singular.
2. A word matches exactly, or, if it is the last one typed, as a beginning. Name beats search words; search words beat the Category's name and words. At least one word must match the row itself.
3. Steps, the first that finds anything wins: all words; the whole text inside a name, as today; all words with one slip each; half of the words; half with slips.
4. Equal score: main before Subcategory, then the order of the list.
5. Words are found by id, else by the same name (`nameKey`) and Kind under the same kind of parent. So a person's own "Pets" finds "vet".
6. Words of a ready-made Subcategory the person lacks count for its Category. Words of a ready-made Category they lack count for its stand-in (R11), else for nothing.
7. Archived ones are never found, except in the filter of the Custom report: that list shows them under "Archived", so there they are found by name too (an option, off everywhere else).

**Loading.** About 41 kB with words, 9 kB compressed, in a chunk of its own. New `src/components/domain/use-category-search.ts` (built in F1a) loads it when a picker mounts. Until it is there, or when loading fails, the field works on names alone, as today, and the next typed letter tries again. Offline it comes from the precache like every other chunk.

**Files:** the seven above.

## 3. A2: the read of used Categories

- New `src/db/repositories/category-use-repository.ts`: one query, `SELECT category_id, COUNT(*), SUM(status = 'posted' AND occurred_on BETWEEN ? AND ?) FROM entries WHERE category_id IS NOT NULL GROUP BY category_id`. The dates are today and the same day 12 months before, plus one day; `today` comes from the caller. `category_id` always holds the main Category; a Subcategory stands in `subcategory_id`, which this read does not need. Scheduled and skipped Entries have another `status` and count only for `everUsed`.
- New `src/db/hooks/use-category-help.ts`: `useCategoryHelp()` gives `{ ready, help }`, with `help: CategoryHelp` = `{ recent: ReadonlyMap<CategoryId, number>; everUsed: ReadonlySet<CategoryId>; hasBusinessBook: boolean }`. A2 makes `src/domain/categories/category-help.ts` with this type and `NO_CATEGORY_HELP` (empty maps, `hasBusinessBook: true`, so nothing is hidden), and exports both; A3 adds the rules to it. The repository is loaded by `import()`, because `scripts/chunk-budget.mjs` guards `src/db/repositories/`.
- `hasBusinessBook` comes from `useBooks()`: a Book that is not archived and not `HOME_BOOK_ID`.
- New key `categoryHelp` under `'entries'` in `query-keys/categories.ts`, so every Entry write refreshes it. `gcTime: 0`: a form never starts with an old count.
- `ready` is false until both reads have answered or failed. When the count fails, both maps are empty: the order of the list counts. When the Books cannot be read, `hasBusinessBook` is true: nothing is hidden. Nothing says "0". QA1 has a row for each of the two failures, and for both at once.
- Nothing is stored or sent.

**Files:** these two, `query-keys/categories.ts`, `src/db/index.ts`, `category-help.ts` (new), `src/domain/index.ts`.

## 4. A3: first choices, business rule, pictures

The rules go into `src/domain/categories/category-help.ts` (made by A2) and a new `category-picture.ts`, both small and exported from `src/domain/index.ts`.

- `firstChoices(pickable, value, { recent, lead })`: the 8 with the highest `recent`, ties and the rest in list order; then sorted in list order; then the chosen one if it is missing. `lead` (Business Costs in a business Book) gives just that one and the chosen one.
- `leadCategory(categories, kind, bookId)`: `cat-business-costs` when the Kind is Expense, `bookId` is a business Book, and the Category is there and not archived; else null.
- `hiddenCategories(help, { keep, filter })`: `cat-business-costs` unless there is a business Book or it is in `keep` (the stored or picked ids; for Category Limits and the watch list also those with a limit); with `filter` also unless it was ever used. The table under R22 says which place is which. Merge, the parent picker, Reorder and the Categories page do not call it.
- `pictureOf(category)`: `category.emoji`, as `CategoryRow` does today and a CSV file can bring one, else `category.icon`, else for the 12 first ids the icon of the list (12 pairs in this file, so the list is not loaded for it), else null.

`chipCategories` and `CHIP_LIMIT` in `src/components/domain/category-choices.ts` go; `firstChoices` takes their place.

**Files:** the two above, `src/domain/index.ts`.

## 5. Part 1: the screens

**F1a.** The parts that stand alone.

- New `CategorySearch.tsx`: field, status line, results, "Show all", "Not sure". Used by the picker, "More" and Saved Titles. New `use-category-search.ts` (§2).
- `CategoryIcon` gets the 11 new pictures: Hammer, Scissors, Bus, Dumbbell, Umbrella, Armchair, HandCoins, Store, KeyRound, Users, CirclePlus. All exist in the installed lucide version. `icon-choices.ts` offers them too. `CategoryRow.tsx` draws `pictureOf`.

Files: the two new ones, `CategoryIcon.tsx`, `icon-choices.ts`, `CategoryRow.tsx`.

**F1b.** `CategoryPicker` gets two new required props: `help: CategoryHelp` and `level: 'main' | 'both'`, and an optional `bookId`. Required, so that no picker forgets the business rule. `onChange` becomes `(categoryId, subcategoryId: CategoryId | null) => void`. F1b also passes the new props at every call, with no other change there, so that the app builds after it. `LoanInterestFields` gets its final props here, `help` required, so that no later ticket has to touch it. Until F2a to F3b hand in the real `help`, the calls pass `NO_CATEGORY_HELP` (§3).

- DOM order: label; search field; status line (`role="status"`); then the results list or the group of first choices with "More"; the error; the line of R18. The results are a `ul` of buttons, as in today's "More".
- The picker keeps the `recent` it mounted with (`useState`), so the use does not reorder it while it is open. A change of Kind or Book works out the first choices again from that same `recent` (R14, R23).
- A picker mounts only when `ready` is true: the container counts it among its first reads.
- 320 px: first choices wrap; a result is one button over the full width, at least 44 px high, and its text wraps. Nothing is cut off at 200%.
- Over a modal: "More" is a dialog on top of the form, as today; what is behind it cannot be pressed. The results open in the page, not as a layer.

Files: `CategoryPicker.tsx`, `CategoryMoreDialog.tsx`, `category-choices.ts`, and nine calls: `EntryExtraFields.tsx`, `BulkCategoryDialog.tsx`, `LoanEditorFields.tsx`, `LoanInterestCategoryField.tsx`, `LoanInterestFields.tsx`, `ContributionFields.tsx`, `ForgiveDialog.tsx`, `LoanPaymentDialog.tsx`, `LoanSection.tsx`. The brief hands over the signatures of `CategorySearch`, `use-category-search` and `category-help.ts`, so that the Worker reads only the files it changes.

**QF1.** Expected after F1b: type errors in `CategoryPickerClear.test.tsx` and `LoanInterestFields.test.tsx` (both in `src/components/domain/__tests__/`), which draw the two parts without the new props, and in a test that imports `chipCategories` or `CHIP_LIMIT`, if there is one. F1b reports the exact errors; QA adds the props and changes no expectation. F2a to F6 start from the green branch. When `help` in the data types of F2a to F6 gives type errors in other tests or harnesses, the builder reports them and QA2 or QA3 repairs them in the same way; in `SectionContext` it is optional, like `categories` beside it.

**F2a.** `changeCategory` in `hooks/form-actions.ts` takes `(categoryId, subcategoryId = null)`; `withCategory` already takes both, so both change in one step, and the title's auto-fill leaves them alone afterwards. `use-entry-editor.ts` is long: the help read goes into `use-entry-lookups.ts`, which also builds the `SectionContext` for the Loan section; that type gets `help` beside `categories`. Files, all in `src/features/entries/`: `EntryExtraFields.tsx`, `SubcategoryChips.tsx`, `model/entry-editor-data.ts`, `model/sections/section-model.ts`, `hooks/form-actions.ts`, `hooks/use-entry-lookups.ts`, `hooks/use-entry-editor.ts`, `hooks/sections/LoanSectionView.tsx`, `components/sections/LoanSection.tsx`.

**F2b.** Files: `BulkCategoryDialog.tsx`, `model/bulk-category-dialog.ts`, `hooks/use-bulk-category.ts`. Bulk change has no single Book, so it passes no `bookId` and R23 does not apply.

> **For M5.5 (#36):** its F1 changes the same form. PR 1 changes `EntryExtraFields.tsx`, `SubcategoryChips.tsx`, `form-actions.ts`, `entry-editor-data.ts`, `section-model.ts`, `use-entry-editor.ts`, `use-entry-lookups.ts`, `LoanSectionView.tsx` and `LoanSection.tsx`; PR 2 changes the last two again and adds `model/sections/loan-double.ts`. No section is added or moved.

**F3a and F3b.** `level="main"` and the line of R18, which `CategoryPicker` draws itself. `countedCategoryId` keeps a main Category. All in `src/features/goals-loans/`.

- F3a: `LoanEditorFields.tsx`, `LoanInterestCategoryField.tsx`, `LoanPaymentDialog.tsx`, `use-loan-editor.ts`, `use-loan-payment.ts`, `model/loan-editor.ts`, `model/loan-payment-form.ts`.
- F3b: `ContributionFields.tsx`, `ForgiveDialog.tsx`, `use-loan-forgive.ts`, `use-recurring-contribution.ts`, `model/forgive-form.ts`, `model/contribution-form.ts`.

**F4a.** `CategoriesSection` gets the search and `hidden`. A match on a Subcategory shows its Category's check box. "Not these categories" and "No subcategory" stay. `use-report-filters-panel.ts` reads `help` itself, which serves the Monthly ledger and the Tax report; their Views spread the panel and need no change. The Custom report builds its own panel in `use-custom-report.ts` and reads `help` there. Files: `CategoriesSection.tsx`, `panel-draft.ts`, `FiltersPanel.tsx`, `ReportFilterGroups.tsx`, `use-report-filters-panel.ts`, `use-entries-page.ts`, `EntriesPageView.tsx`, and in `src/features/reports/` `hooks/use-custom-report.ts`, `model/custom-report-data.ts`, `model/ledger-data.ts`.

**F4b.** `categoryChips` in `features/reports/model/summary-data.ts` follows R21. Files: that one, `SummaryChips.tsx`, `use-summary.ts`.

Breakdown, Tax report and Category report need nothing: they make rows only from Entries, or from an average above zero.

**F5.** `categoryRows` (`budget-scope.ts`) and `limitsPage` (`category-limits-rows.ts`) each say which rows are closed; the Views draw the button. `WatchCategoriesDialog` uses the shared search instead of `searchOptions`. Files: those two, `BudgetScopeFields.tsx`, `CategoryLimitsView.tsx`, `watch-categories.ts`, `WatchCategoriesDialog.tsx`, `use-budget-editor.ts`, `use-category-limits.ts`, `use-watched-categories.ts`, and the types in `budget-editor-data.ts` and `category-limits-data.ts`.

**F6.** The Saved Title editor shows `CategorySearch` for both Kinds above its two dropdowns; a match fills both. `MergePickerDialog` gets an optional search, which only Categories switch on; Accounts and the others stay as they are. `ParentPickerDialog` has at most 30 rows under two headings and stays. CSV import has no Category picker. Files: `SavedTitleEditorFields.tsx`, `saved-title-editor-data.ts`, `use-saved-title-editor.ts`, `MergePickerDialog.tsx`, `CategoryEditorView.tsx`, `category-merge.ts`.

**Back and Reload.** Typed search text and "Show all" are never kept and never count as an edit: Back from an untouched form with text in the field asks nothing. A picked Category is an edit, as today.

## 6. B1: first join by fixed ids

`STARTER_IDS` (`src/domain/sync/starter-categories.ts`) becomes all 272 ids, from `ready-made/list.ts`. To keep the list out of the main file, `first-join` and `brake` leave `src/domain/sync/index.ts` (`starter-categories` is not in it). Nobody takes them through the barrel: `db/sync/` and the tests use deep paths.

`isUntouched` needs no change: it looks at `STARTER_IDS` and the stamps, and both the 12 and the 272 pass.

**`settleStarters` is worked out again.** For each row of this Device with a built-in id that Drive does not have:

1. **Used:** anything names it, apart from `parent_id` of a built-in Subcategory that goes itself. Today `namedCategories` counts every `parent_id`, so a deleted "Pets" would come back because of its own untouched Subcategories.
2. **Changed:** `updated_at` differs from `created_at`.
3. With a Delete Marker in Drive: used stays, stamped above the marker; changed and unused stays as it is, and the newer wins; neither: goes.
4. Without a marker, when Drive has at least one Category: used or changed stays; neither goes, without a marker. So a new Device does not push 260 rows to someone who has the old 12.
5. Subcategories first, then Categories: one that stays keeps its Category, stamped above the marker if there is one.

| Case | Result |
| --- | --- |
| Untouched new Device; Drive has the old 12, or the full list | Drive as it is |
| New list and Entries here; old 12 in Drive | Drive wins for the 12; used ones stay with their Category; unused ones go |
| Old 12 and Entries here; new list in Drive | Drive wins for the 12; the rest comes from Drive |
| Deleted in Drive; unused, unchanged here | Stays deleted, its untouched Subcategories too |
| Deleted in Drive; used here | Stays on both, with its Category |
| Deleted in Drive; changed, unused here | The newer of the two |
| Deleted or archived here; still in Drive | Drive wins (ADR 0065) |
| Added here from Suggested Categories, unused; not in Drive | Stays: it counts as changed (§8) |
| Nothing in Drive | This Device's rows go up as they are |
| Same name, one made by the person | Two Categories, until S1 |
| Same built-in Subcategory, under another Category here than in Drive (moved by hand, or by Merge) | It stands where Drive has it. Entries here keep the old pair until S1 (§11) |
| Drive made the Category of a used built-in Subcategory into a Subcategory itself | The used one would be a third level: S1 (§11) |
| **Level:** a built-in Category is a main one here and a Subcategory in Drive, or the other way round | It stands where Drive has it. Entries here keep the old pair until S1 (§11) |

The last three rows (another Category, third level, other level) cannot reach a person before S1: `SIGN_IN_OFFERED` is false, and S1 blocks #885, which offers Sync. B1 leaves them alone and does not guess. The watch list needs nothing: `watchedIn` drops ids that are gone.

**Check after every join of B1** (QA6): the Category of each Entry, Saved Title and Loan is a main one, and each Entry and Saved Title with a Subcategory names the Category that this Subcategory stands under. This holds in every row of the table but those three, which QS1 tests.

**Files:** `starter-categories.ts`, `first-join.ts`, `src/domain/sync/index.ts`.

## 7. B2: the Brake

A deliberate difference from SRS 02 §5.3.10, recorded in the new decision record. `checkBrake` leaves a Category out of the removals **and** of the total only when all hold:

- It has one of the 272 ids.
- It is as we ship it: name, Kind, parent, icon, colour, emoji, place, not archived. For the 12, the first form counts too (`STARTER_CATEGORIES`: "Utilities", no icon, the old place).
- Nothing names it, on this Device, in any file being merged, or in the result: Entries, Budgets, Category Limits, Loans, Saved Titles, schedules, Saved Reports, Recently Deleted. Two things are no use: `parent_id` of a built-in Subcategory that is left out itself, and the deleted copy, in Recently Deleted, of a Category that is left out itself.

The limits do not change: more than 20, or at least 5 that are more than 10%. Because the unused ones leave the total too, the 10% is taken from fewer items: of 50 items with 12 unused ones, 5 real deletions stop Sync (5 of 38), where today they do not (5 of 50). Stricter, never looser. Settled by Boss Man.

One that the person reordered, or added from Suggested Categories (it stands at the end, §8), is not in its shipped place and counts. That is the careful side. "Keep them" (`keepItems`) keeps every removed item, as today, those left out included. At a first join the same function decides whether a Safety Backup is made first.

`namedCategories` of B1 is shared, not copied. **Files:** `brake.ts`, `starter-categories.ts`, new `ready-made/as-shipped.ts`.

Tests: each limit at its edge (20 and 21; 5 of 50 and 5 of 49, counted without the unused ones), with 12 and with 272 Categories; 25 added from Suggested Categories and deleted again (stops); one reordered; 30 unused ones deleted; 30 deleted of which one has an Entry, a Limit, a Saved Title, a Saved Report filter or a deleted Entry; renamed; archived; real Entries deleted beside unused Categories.

## 8. B3: adding suggested Categories

- New `ready-made/suggestions.ts`: `suggestions(categories, { hasBusinessBook })` gives, for each ready-made Category, `new`, `partly` (with the person's Category and the missing Subcategories), `archived`, `name-taken` (with the other Kind), and leaves out what is complete. "There" means: the same id anywhere, in whatever place; else the same `nameKey` and Kind under the same parent, archived ones too. A Subcategory with the same name under its parent is there. A ready-made Category that the person has turned into a Subcategory is there and gets no offer of its own Subcategories, since they would be a third level.
- **Which id.** A Category gets its built-in id. A Subcategory gets its built-in id only under the built-in Category; under a person's **own** Category ("In your category Pets") it gets a random id, as any Subcategory made by hand. Otherwise a first join would move it to Drive's `cat-pets` while the Entries still name the own "Pets". The random ids are made once per press, in the container, and every retry of that press sends the same ones.
- New `src/db/repositories/suggested-categories-repository.ts` and `src/db/hooks/use-add-suggested-categories.ts`, through `useReadThenWrite`: reads Categories and Delete Markers, works out the suggestions again, and writes only what is still missing. Categories first, then Subcategories, in one transaction. The order is `endOfGroup`, as for any new Category.
- **Stamp:** `created_at` is now; `updated_at` is one more, or one above the newest Delete Marker of that id. So a Device no longer counts as untouched, and a join does not drop the choice.
- **Deleted before, copy still in Recently Deleted.** The Category is added fresh. The copy stays there, because it can hold Saved Titles. Restoring it then finds its own id alive: `checkCategory` in `restore-check.ts` today looks only for another Category with that name, so it gets one more line that answers `name-taken`, whose text exists. The copy must not block a second delete either. Today it does: a deleted Category lists its own id and its Subcategories in `category_ids` of its copy (`bundle.ts`), and `usage-repository.ts` counts every copy that lists the id as a use. So the `bin` condition for a Category leaves out copies whose `item_type` is `category`: they hold the Category itself, never something that uses it. Copies of Entries, Budgets and Loans count as before. Two copies of one Category can then exist, so a Restore stamps its rows above the newest Delete Marker of their ids, not only above the time of its own copy; otherwise, on a Device whose clock is behind, the next Sync would take the Category away again.

| Case | Stored | The person reads |
| --- | --- | --- |
| Storage refuses, then recovers | All picked ones, once | Today's save banner |
| The answer is lost; sent again | Nothing twice, random ids too: the same id comes again (`ON CONFLICT(id) DO NOTHING`), and the name is there by then | As today |
| The check after the save fails | As written | Today's "unchecked" text |
| The Category for a missing Subcategory is deleted before the retry | Nothing for that Category; the others are added | The count of what was added |
| Another tab or Device made the same name meanwhile | Only what is still missing | The count of what was added |
| Pressed again in the open page; after Back and opening again | Nothing more; the page no longer offers it | "You already have…", or what is left |
| "Use here" in another tab during the write | All or nothing | As today |

**Other paths that make or bring back a Category:** form, CSV import, Undo, Restore from Recently Deleted, Backup restore. Form and CSV use random ids: nothing changes. Undo of a delete goes through `checkCategory` and gets the new line. Backup restore replaces everything, old lists included.

There is no Undo for "Add": the number stands on the button before the press, and each one can be archived or deleted.

**Files:** the three new ones, `restore-check.ts`, `usage-repository.ts`, `recently-deleted-statements.ts`, `src/db/index.ts`, `src/db/save/save-keys.ts`.

Tests, among the rows above: delete, add again, delete again, then restore each copy; the same with one Subcategory; a deleted Entry that names the Category still blocks.

## 9. G1 to G3

**G1.** New lazy route `settings/categories/suggested` in `features/categories/index.ts`. A fixed path wins over `settings/categories/:categoryId`, so the order does not matter. New `SuggestedCategoriesPage.tsx`, `components/SuggestedCategoriesView.tsx`, `components/SuggestedCategoryRow.tsx`, `hooks/use-suggested-categories.ts`, `model/suggested-form.ts`, `model/suggested-texts.ts`; changed: `ManageCategoriesView.tsx` (button between "Reorder" and "New category"). DOM order: title, hint, Expense, Income, the Add button, which stays in view at the bottom. While Categories or Books are being read, the page shows no list and the button is off; a failed read shows `LoadError` with its retry, never "You already have every…". Back or Reload with ticks: they are gone, nothing is asked, nothing was stored. At 320 px each row is a check box with its name, and the "Show" button below it.

**G2.** `CategorySection.tsx`, `ManageCategoriesView.tsx`, `manage-categories-data.ts`, `use-manage-categories.ts`, `category-list.ts`. Reorder moves main Categories only and stays as it is.

**G3.** In the Loan section, which knows the Loans and the chosen Subcategory: new `doublePaymentNote(slice, core, ctx)` in a new file `model/sections/loan-double.ts`. It knows the four ids, and the same four names for a person's own Subcategory. It uses `loanChoices` for an Entry of today or before (a Loan that is not archived, not paid off, in the same currency and paid in the same direction); for a Scheduled Entry, an open Loan in that currency that the person pays back. Nothing once the Entry is linked. Files: that one, `loan-texts.ts`, `hooks/sections/LoanSectionView.tsx`, `components/sections/LoanSection.tsx`, all in `src/features/entries/`.

## 10. QA5 and B4: the full list goes live

**QA5 comes first, so that about 350 test files need no change.** `firstRunSeed` in `src/db/testing/seeds.ts` is used by `ONBOARDED` and most database tests. It gets its own rows: Main Currency, "Cash" and the 12 of `STARTER_CATEGORIES`. That is a true state: a person who set the app up before this. New `newPersonSeed` runs the real `confirmMainCurrencyStatements`. Then only these test the new list: `first-run.test.ts` (12 rows in two places), `demo-seed.test.ts`, and the `e2e/` files, which go through the real first run. No file in `e2e/` names Transport, Utilities, Entertainment or another chip that leaves the first 8; `addExpense` presses Groceries, which stays. QA7 repairs any `e2e/` file that B4 breaks all the same.

**B4.** `starterCategoriesStatements` moves from `categories-repository.ts` to `first-run-repository.ts`, which is already loaded ahead of the press, and writes the full list with icons: two statements (Categories, then Subcategories) with `json_each`, `INSERT OR IGNORE`, one stamp for all, in the same transaction as the Main Currency. Lost answer or second press: nothing twice, as today. Nothing is ever added at startup.

- The comment in `starter-categories.ts` says that these 12 are the first form, for Devices set up before.
- CSV (`csv-import-match.ts`): after the search by name fails, "Utilities" and "Bills and Utilities" both find `cat-utilities`, if it is a main Category whose name is still one of the two. A file's own Kind, when it names one, must be Expense.
- `demo-seed.ts` uses the same statements. Its own "Pets" with "Vet" and "Pet food" (`src/db/dev/demo-data.ts`) has names of the list: B4 removes these three, and the two demo Entries in `demo-entries.ts` name the built-in Pets with its own vet and pet food Subcategories. QA7 updates `demo-seed.test.ts`.

**Files:** `first-run-repository.ts`, `categories-repository.ts`, `starter-categories.ts`, `csv-import-match.ts`, `demo-data.ts`, `demo-entries.ts`.

**Old data.** A Backup made before restores its own Categories and nothing else. One made after opens in an older version of the app: the rows are ordinary. QA7 tests a format v1 fixture of each of the 4 stored versions.

**M5.6 (MCP).** Its `get_context` would hand out 272 rows, about 16 kB by estimate. Its plan gets one line after this merges: main Categories always; Subcategories only when used or made by the person; the rest on request.

## 11. S1: same name, or another place, at the first join 🔴

S1 settles two things at a first join: two Categories of the same name, and a built-in one that stands in another place here than in Drive. Own pull request; the **Owner merges**, because it rewrites the Category of saved Entries, Loans and Saved Titles, and in the first case of Budgets. Blocks #885. Boss Man has the plain alternative for the Owner: leave two of the same name, and offer the Merge that exists. The second part has no such alternative: without it, an Entry with a wrong pair cannot be saved again after an edit (`entry-validation.ts`: `subcategory-not-under-category`, `category-not-main`).

### Same name

- **When:** only in `joinData`, never in a later merge. One of the two has a built-in id; same `nameKey`, Kind and level. Two that people made stay two.
- **Which stays:** the one in Drive, in both directions, since other Devices use it already. The one here goes, with a marker, so that a copy on a third Device goes too.
- **Subcategories** under the two are matched by name in the same way; the rest move under the one that stays.
- **Archived** in Drive: it stays the target and stays archived, so old Entries read the same. **Different Kind:** two, as today.
- **A third Device,** offline, that still writes the id that went: its Entry arrives naming a Category with a marker. Today a merge takes such a row as it is, and `missing-links.ts` only counts it. So S1 must solve this itself: no Entry may be left without a Category. If its plan finds no safe way, stop and report.

### Another place

The Category stands where Drive has it (ADR 0065). What names it here follows:

| Here | In Drive | Entries and Saved Titles here become |
| --- | --- | --- |
| "Shoes" under Shopping (Clothing was merged into it) | "Shoes" under Clothing | Clothing + "Shoes" |
| Subscriptions under Entertainment | Subscriptions is a main Category | Subscriptions, no Subcategory |
| Subscriptions is a main Category | Subscriptions under Entertainment | Entertainment + Subscriptions |
| "Mine" under Subscriptions, a main Category | Subscriptions under Entertainment | "Mine" moves up under Entertainment: Entertainment + "Mine" |

- The last row holds for any Subcategory that stays, built-in or the person's own, used or not: there is never a third level.
- A Loan keeps only a main Category: it gets the main one of the new pair.
- These are the pair rules of today's move between levels (`level-move.ts`), used and not copied.
- **Budgets and Category Limits** keep the Category they name. So a limit on Shopping no longer counts those shoes, for past months too, and one on Clothing does. The Owner sees this sentence with S1.

### For both

- The rewrite works on the merged result, not on the rows of this Device before the merge: a new stamp there would beat a newer edit in Drive. Every rewritten row gets a new stamp.
- Copies in Recently Deleted are rewritten in the same way, so that a Restore brings no wrong pair back.
- The moves use the rules of Merge (`category-id-rewrite.ts`, `category-merge-bin.ts`, and for the same name `category-merge-budget.ts`), not new ones. No amount, date, Account or currency changes.
- A Safety Backup is made before, always when S1 would change an Entry.
- After the join, the check of §6 holds in every row of its table, copies in Recently Deleted included.
- Tests: the totals of each Account, Book and period are equal before and after, in both parts; the totals of each Budget too for the same name; both directions; every row above; filed tax returns keep their figures (ADR 0054).

**A later merge can make the same wrong pair:** one Device moves "Shoes" to Shopping, another one, offline, saves Clothing + "Shoes". This can happen today with any Subcategory; the longer list makes it more likely. The plan of S1 either covers it with the same rule or names it as a ticket that blocks #885.

Its Lead writes a short plan before the first line of code: the third Device, the later merge, and which rules can be used as they are. A `specialist` checks it.

## 12. Money writes, and what is not touched

Part 1 writes nothing new: an Entry saves through the same path with two ids that it could already carry. Part 2 writes only Categories (§8, §10) and, at a first join, leaves out unused ones (§6). Neither changes an Entry, Budget, Loan or Saved Title. S1 does (§11): the Category of an Entry, never its amount, date, Account or currency.

A Category chosen in a form and deleted in another tab before Save: refused, as today.

New names for the contract map after the merge: `searchCategories`, `CategoryHelp`, `firstChoices`, `pictureOf`, `useCategoryHelp`, `CategorySearch`, `READY_MADE`, `suggestions`.

## 13. Known limits

- A Loan keeps only the main Category. A follow-up for the Owner, noted by Boss Man.
- A built-in Category that was only reordered, or that came from Suggested Categories, counts for the Brake.
- The phrases prove that list and search fit together, not that people think this way. The trials show that.
