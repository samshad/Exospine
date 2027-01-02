# Code Map

Where things are and what to reuse. **Not for blind QA** (`lead-qa-verification`, `test-writer`, `browser-walker`).

- Shows what is on `dev`, so only merged work. Work in progress (#34, #36) stands in its build plan (`docs/specs/`) and its branch.
- Every shared name: [contract map](ROADMAP.md#contract-map). Layers and folder roles: [`ARCHITECTURE.md`](ARCHITECTURE.md).
- Built by `node docs/code-map/build.mjs`; change the lists in that script, never this page.

**How to read it.** A feature's `hooks/`, `model/` and `components/` stand beside its screens. Database files are in `src/db/repositories/` (`loans` is `loans-repository.ts`; `loan*` stands for the rest), data hooks in `src/db/hooks/`. A helper with no file behind it is in the file of its name: `useLoans` in `src/db/hooks/use-loans.ts`, `EntryRow` in `src/components/domain/EntryRow.tsx`. Else its file follows in brackets, without the ending; "+" joins helpers of one file. These paths start at `src/`, or are in the folder the area names.

## Areas

### Entries and Transfers

`/entries`, `/entries/:entryId`

- Screen `src/features/entries/`: **`EntriesPage.tsx`**, `EntryEditor`
- Edit and save: `EntryEditor.tsx` → `hooks/use-entry-editor.ts` → `useSaveEntry` (`use-entries`); also `hooks/entry-submit.ts`, `hooks/use-transfer-editor.ts`, `hooks/sections/registry.ts`, `useSaveTransfer` (`use-transfer-writes`)
- Rules `src/domain/entries/`: `entry`, `entry-validation`, `transfer`, `entry-filter`, `counting`
- Database: `entries`, `filtered-entries`, `filtered-totals`, `linked-entries`, `entr*`, `selection-*`, `transfer-*`, `bulk-*`, `repeat-*`, `totals-row*`; hooks `useFilteredEntries`, `useDeleteEntry` (`use-delete-writes`), `useBulkEdit` (`use-bulk-edit-writes`)
- Reuse: `EntryRow`, `EntryFilterBar` (`components/domain/entry-filter/EntryFilterBar`), `directionFor` (`refund`), `filterToSearch` (`filter-address`)

### Scheduled, Subscriptions, Calendar

`/entries/scheduled`, `/entries/subscriptions`, `/entries/calendar`

- Screen `src/features/scheduled/`: **`ScheduledPage.tsx`**, `AutoPayRunner`, `CalendarPage`, `DueStrip`, `RecurringBurnCard`, `SubscriptionsPage`
- Rules `src/domain/schedule/`: `recurrence`, `resolution`, `auto-pay`, `batch-pay`
- Database: `schedule-queries`, `schedule-*`; hooks `useWaitingEntries` (`use-schedule-reads`), `useResolve` (`use-resolution-writes`), `useAutoPayRun`
- Reuse: `dueDateOf` (`waiting-window`), `nextDueOn` (`recurrence`), `resolutionBlock` (`resolution-block`), `repeatText` (`schedule-texts`)

### Accounts

`/accounts`, `/accounts/:accountId`

- Screen `src/features/accounts/`: **`AccountsPage.tsx`**, `AccountDetails`, `AccountDetailsPage`, `AccountEditor`, `CloseAccountDialog`, `CorrectBalanceDialog`, `ManageAccountsPage`
- Edit and save: `AccountEditor.tsx` → `hooks/use-account-editor.ts` → `useCreateAccount` (`use-account-writes`); also `useCorrectBalance`
- Rules `src/domain/accounts/`: `account`, `account-guards`, `close-plan`, `balance-correction`
- Database: `account-stats`, `accounts`, `account*`, `balance-*`, `counted-balance-*`; hooks `useAccounts`, `useAccountSummaries` (`use-account-stats`), `useCloseAccount` (`use-account-close`), `useMergeAccounts` (`use-account-merge`)
- Reuse: `AccountPicker`, `accountLabels` (`account-label`), `isOnClosedAccount` (`account-guards`)

### Books (Home and Business)

`/settings/books`

- Screen `src/features/books/`: **`BooksPage.tsx`**, `BookEditor`
- Edit and save: `BookEditor.tsx` → `hooks/use-book-editor.ts` → `useCreateBook` (`use-book-writes`)
- Rules `src/domain/books/`: `book`, `book-scope`, `book-guards`
- Database: `books`, `book*`; hooks `useBooks`, `useDeleteBook` (`use-book-writes`)
- Reuse: `BookPicker`, `BookPill`, `BookSwitcher`, `isInBookScope` + `hasActiveBusinessBook` (`book-scope`)

### Categories and Saved Titles

`/settings/categories`, `/settings/categories/suggested`, `/settings/saved-titles`

- Screen `src/features/categories/`: **`ManageCategoriesPage.tsx`**, `CategoryEditor`, `SavedTitleEditor`, `SavedTitlesPage`, `SuggestedCategoriesPage`
- Edit and save: `CategoryEditor.tsx` → `hooks/use-category-editor.ts` → `hooks/use-category-save.ts` → `useSaveCategory`; also `hooks/use-saved-title-editor.ts`, `useUpdateSavedTitle` (`use-saved-titles`)
- Rules `src/domain/categories/`: `category`, `category-choices`, `category-help`, `category-merge`
- Database: `categories`, `saved-titles`, `suggested-categories`, `categor*`; hooks `useCategories`, `useCategoryHelp`, `useMergeCategory` (`use-category-merge`), `useAddSuggestedCategories`, `useSavedTitles`
- Search: `CategorySearch`, `CategorySearchField`, `useCategorySearch` (`components/domain/use-category-search`), `searchCategories` (`domain/categories/ready-made/search`)
- Reuse: `CategoryPicker`, `CategoryPictureMark` (`components/domain/CategoryIcon`), `categoryPathLabel` (`category-label`), `subcategoriesOf` (`category`)

### Budgets

`/plan/budgets`, `/plan/budgets/:budgetId`

- Screen `src/features/budgets/`: **`BudgetsManagePage.tsx`**, `BudgetCharts`, `BudgetDetailPage`, `BudgetEditor`, `BudgetHistoryPage`, `BudgetsCard`, `CategoryLimitsPage`, `PlanBudgetsSection`
- Edit and save: `BudgetEditor.tsx` → `hooks/use-budget-editor.ts` → `hooks/use-budget-saves.ts` → `useCreateBudget` (`use-budget-writes`); also `useUpsertLimit` (`use-budget-limit-writes`)
- Rules `src/domain/budgets/`: `budget`, `period`, `counting`, `progress`, `category-limits`
- Database: `budget-totals`, `budgets`, `budget*`; hooks `useBudgets`, `useBudgetTotals`, `useBudget` (`use-budgets`)
- Reuse: `ProgressMeter`, `periodAt` (`period`), `budgetProgress` (`progress`)

### Goals

`/plan/goals`, `/plan/goals/:goalId`

- Screen `src/features/goals-loans/`: **`ManageGoalsPage.tsx`**, `GoalDetailPage`, `GoalEditor`, `GoalsLoansCard`, `PlanGoalsSection`
- Edit and save: `GoalEditor.tsx` → `hooks/use-goal-editor.ts` → `useCreateGoal` (`use-goal-writes`); also `useSaveGoalContribution` (`use-goal-contribution`)
- Rules `src/domain/goals/`: `goal`, `progress`, `pace`, `contribution-plan`
- Database: `goal-writes`, `goals`, `goal*`; hooks `useGoals`, `useGoalSavedTotals` (`use-goals`), `useGoalEntries`
- Reuse: `goalRemaining` + `goalReached` (`progress`), `goalLinkFits` (`goal-link`)

### Loans

`/plan/loans`, `/plan/loans/:loanId`

- Screen `src/features/goals-loans/`: **`LoansListPage.tsx`**, `GoalsLoansCard`, `LoanDetailPage`, `LoanEditor`, `LostLoansNotice`, `ManageLoanRows`, `ManageLoansPage`, `PlanLoansSection`
- Edit and save: `LoanEditor.tsx` → `hooks/use-loan-editor.ts` → `useSaveLoan`; also `useCreateLoan` (`use-loan-writes`), `usePayLoan` (`use-loan-actions`)
- Rules `src/domain/loans/`: `loan`, `loan-amounts`, `loan-edit-check`, `pay-plan`, `loan-actions`
- Database: `loan-actions`, `loan-faults`, `loan-orphans`, `loan-save`, `loan-writes`, `loans`, `loan*`; hooks `useLoans`, `useLoan` + `useLoanTotals` (`use-loans`), `useUndoLoanAction` (`use-loan-actions`)
- Reuse: `loanPartOf` (`loan-part`), `loanRemaining` (`loan-amounts`), `isWaitingInstallment` (`installment-changes`), `splitInstallments` (`installment-split`)
- `useCreateLoan` saves a new Loan, `useSaveLoan` an edited one.

### Reports

`/reports`, `/reports/custom`, `/reports/saved`

- Screen `src/features/reports/`: **`ReportsHub.tsx`**, `AccountLedger`, `AccountLedgerPage`, `AccountYear`, `AccountYearPage`, `CategoryReport`, `CustomReport`, `MonthlyLedger`, `ReportsDoor`, `SavedReport`, `SavedReportsList`, `Summary`, `TaxReport`
- Edit and save: `CustomReport.tsx` → `hooks/use-custom-report.ts` → `hooks/use-save-report.ts` → `useCreateSavedReport` (`use-saved-report-writes`)
- Rules `src/domain/reports/`: `report-policy`, `report-filter`, `report-totals`, `saved-report`
- Database: `saved-reports`, `report-*`, `saved-report*`; hooks `useReportTotals`, `useBreakdownGroups` + `useTrendGroups` (`use-report-history`), `useSavedReports`
- Reuse: `toEntryFilter` (`report-filter`), `reportTotals` (`report-totals`), `BarChart` (`components/domain/charts/BarChart`), `LineChart` (`components/domain/charts/LineChart`)

### Tax (rates, filings, payments)

`/settings/tax-rates/:taxRateId`, `/reports/tax`

- Screen `src/features/tax/`: **`TaxRatesSection.tsx`**, `FilingSection`, `TaxChip`, `TaxPaymentWindow`, `TaxRateEditor`
- Edit and save: `TaxRateEditor.tsx` → `hooks/use-tax-rate-editor.ts` → `useUpdateTaxRate` (`use-tax-rate-writes`); also `hooks/use-filing-dialog.ts`, `useSaveTaxFiling` (`use-tax-filing-save`)
- Rules `src/domain/tax/`: `entry-tax`, `tax-rate`, `tax-filing`, `filed-return`, `tax-return`
- Database: `tax-filings`, `tax-rates`, `tax-settlement`, `tax-*`; hooks `useTaxRates`, `useTaxFilings`, `useTaxPaid`, `useTaxEnabled`
- Reuse: `TaxPart` (`components/domain/tax/TaxPart`), `inclusiveTax` (`inclusive-tax`), `formatTaxRate` (`tax-rate`)
- The Tax Report screen is `src/features/reports/TaxReport.tsx`.

### Overview

`/overview`

- Screen `src/features/overview/`: **`OverviewScreen.tsx`**, `RecentActivity`
- Database: `any-entries-query`, `day-totals-query`, `month-totals-query`, `recent-entries-query`; hooks `useMonthTotals`, `useDayTotals`, `useRecentEntries`
- Reuse: `PlanningCard`, `OverviewCard`
- Cards of other features are put in by `src/app/overview/OverviewComposed.tsx`.

### Recently Deleted, Undo, Restore

`/settings/recently-deleted`

- Screen `src/features/recently-deleted/`: **`RecentlyDeletedPage.tsx`**
- Rules `src/domain/recently-deleted/`: `bundle`, `restore-check`, `restore-repair`, `retention`
- Database: `recently-deleted`, `recently-deleted-*`, `restore*`, `repaired-*`, `lost-links*`, `category-limits-back*`; hooks `useRecentlyDeleted`, `useRestoreItem` (`use-restore-writes`), `useUndoGroup`
- Reuse: `buildDeleteBundle` (`bundle`), `nextStamp` (`restore-stamp`), `runDelete` (`components/domain/delete-undo`), `showUndoToast` (`shared/lib/undo-toast`)

### Settings, formatting, currencies

`/settings`, `/settings/formatting`

- Screen `src/features/settings/`: **`SettingsHubPage.tsx`**, `FormattingPage`
- Edit and save: `FormattingPage.tsx` → `hooks/use-formatting-page.ts` → `useUpdateFormattingSettings` (`use-formatting-settings`)
- Database: `custom-currency`, `device-preferences`, `settings`, `custom-currency-*`, `first-run-*`; hooks `useMainCurrency`, `useCustomCurrencies`, `useDevicePreference`
- Reuse: `SettingsPageHeader`, `CurrencyPicker`

### Backup and CSV

`/settings/data-backup`, `/settings/data-backup/import`

- Screen `src/features/settings/`: **`DataBackupPage.tsx`**, `CsvImportPage`, `UnsaidImportRefusal`
- Rules `src/domain/csv/`: `csv-columns`, `csv-detect`, `csv-import-plan`, `csv-duplicates`
- Backup format v1 `src/domain/snapshot/`: `backup-schema`, `backup-row-specs`
- Write and restore `src/db/snapshot/`: `export-snapshot`, `restore-snapshot`
- Database: `backup-reminder-query`, `csv-*`; hooks `useBackupRestore`, `useClearDevice`, `useCsvImport`, `useCsvExport`
- Reuse: `CsvButton`, `serializeCsvRows` (`csv-rfc4180`)

### Sync and sign-in

- Screen `src/features/sync/`: **`SignInPageSlot.tsx`**, `EraseAllSlot`, `PinnedNoticesSlot`, `SignInHubSlot`, `SyncNoticeSlot`, `SyncQuestionSlot`
- Rules `src/domain/sync/`: `merge`, `currency-merge`, `first-join`, `epoch`, `status`
- Sync engine `src/db/sync/`: `sync-service`, `sync-pass`, `drive-client`
- Session `src/db/session/`: `session-service`, `access-token`
- Login server `servers/login/`: `handler`, `callback`, `refresh`
- Database: `sync-*`; hooks `useSession`, `useSyncStatus` + `useSyncActions` (`use-sync`)
- Reuse: `mergeDevices` (`currency-merge`)

## App and database base

- Routes and shell `src/app/`: `router/routes`, `layouts/AppShell`, `App`
- Editor addresses `src/app/pages/`: `ModalEditorPage`, `LoanEditorPage`
- Plan page `src/app/plan/`: `PlanPage`, `plan-sections`
- Shared UI state `src/app/state/`: `book-scope-store`
- Start and providers `src/app/providers/`: `BootGate`, `AppProviders`
- Migrations `src/db/schema/`: `migrations`, `migrate`
- Worker and client `src/db/`: `worker/db-worker`, `client/worker-client`
- Save Tracker `src/db/save/`: `save-tracker`, `save-write`, `save-keys`
- One tab at a time `src/db/tabs/`: `tab-ownership`
- Query keys `src/db/hooks/`: `query-keys`, `query-client`
- Plain UI parts `src/components/ui/`: `button`, `dialog`, `segmented-control`
- Shared SQL `src/db/repositories/`: `book-scope-sql`, `counted-amount-sql`, `guarded-delete-statements`, `json-guards`, `loan-guards`, `marker-statements`, `merge-guard`, `reorder-statements`, `row-snapshot`, `sql-fragment`, `table-columns`, `usage-repository`

## Reuse first

- Show money: `MoneyAmount`, `formatMoneyDisplay` (`domain/money/money-display`), `useFormatting` (`components/domain/formatting-context`), `totalAmountText` (`components/domain/too-large`), `TooLargeNotice`
- Type money: `AmountInput`, `evaluateAmountExpression` (`domain/money/amount-expression`), `parseAmount` (`domain/money/amount-text`), `amountMessage` (`domain/money/amount-message`)
- Add and round money: `addToSum` + `totalFromSum` + `isTooLarge` (`domain/money/total-amount`), `divideRoundHalfAwayFromZero` (`domain/money/rounding`)
- Today (live in a screen): `useDeviceToday` + `useOpenedOnToday` (`components/domain/use-device-today`)
- Dates: `formatCivilDate` (`domain/dates/date-display`), `compareCivilDates` + `addDays` (`domain/dates/civil-date`), `addMonths` (`domain/dates/add-months`), `periodOf` (`domain/dates/period`)
- Date and period fields: `DateField`, `CivilDateInput`, `PeriodPicker` (`components/domain/period/PeriodPicker`), `MonthStepper`
- Load states: `loadState` + `foldQueryStatus` (`shared/lib/load-status`), `LoadError`
- Editors: `EditorDialog`, `useEditorSession` (`shared/hooks/use-editor-session`), `runSave` (`components/domain/save-run`), `DiscardDialog`
- Form fields: `TextField`, `SelectField`, `NoteField`, `MoreOptions`
- Press only once: `useWriteOnce` (`shared/hooks/use-write-once`), `guardSecondPress` (`shared/lib/second-press`), `OwnPressButton` (`components/domain/SteadyButton`)
- Lists: `ReorderList`, `useHeldOrder` (`components/domain/use-held-order`), `CheckRow`
- Long Category lists: `SearchableList`, `ShowSubcategoriesButton` (`components/domain/SearchableList`), `isLongList` + `longList` (`components/domain/long-category-list`)
- Save failures: `toastIfNotKept` + `isRetryingSave` (`shared/lib/retrying-save`), `KeptLine`
- Database writes: `useReadThenWrite` (`db/hooks/read-then-write`), `usePlannedWrite` (`db/hooks/planned-write`), `saveThroughTracker` (`db/save/save-write`), `saveKeys` (`db/save/save-keys`)
- Refresh after a write: `LEDGER_REFRESH` (`db/hooks/ledger-refresh`), `BIN_REFRESH` (`db/hooks/bin-refresh`), `queryKeys`
- Build SQL: `wherePart` + `joinFragments` + `placeholders` (`db/repositories/sql-fragment`), `scopeFragment` (`db/repositories/book-scope-sql`)
- Plain helpers: `ok` + `err` (`domain/result`), `oneOf` (`domain/one-of`), `nameKey` (`domain/name-key`), `bySortOrder` (`domain/sort-order`), `deviceNow` (`shared/lib/device-clock`)
- Ids and addresses: `newId` (`shared/lib/new-id`), `newEntryId`, `entryPath` (`shared/lib/new-entry-address`), `lazyRoute` (`shared/lib/lazy-page`)
