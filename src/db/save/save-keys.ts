import type {
  AccountId,
  AutoPaySettings,
  BookId,
  BudgetId,
  CategoryId,
  CivilDate,
  EntryId,
  GoalId,
  LoanId,
  SavedReportId,
  SavedTitleId,
  TaxFilingId,
  TaxRateId,
} from '@/domain';

/** What a pending change is about; a newer write with the same key replaces an unsaved older one. */
export type SaveKey =
  | `preference:${string}`
  | 'setting:mainCurrency'
  | 'setting:mainCurrency:confirm'
  | `entry:${string}`
  | `transfer:${string}`
  | `account:${string}`
  | `account-update:${string}`
  | `account-action:${string}`
  | `account-delete:${string}`
  | `account-merge:${string}`
  | `account-purge:${string}`
  | 'accounts:order'
  | `saved-title:${string}`
  | `saved-title-delete:${string}`
  | 'setting:autoAddTitles'
  | 'setting:cycleStartDay'
  | 'setting:taxEnabled'
  | `setting:autoPay:${string}`
  | `resolution:${string}`
  | `auto-pay:${string}`
  | `category:${string}`
  | `category-action:${string}`
  | `category-kind:${string}`
  | `category-delete:${string}`
  | `category-merge:${string}`
  | `suggested-categories:${string}`
  | 'categories:order'
  | `book:${string}`
  | `book-action:${string}`
  | `book-delete:${string}`
  | `budget:${string}`
  | `budget-action:${string}`
  | `budget-limit-mode:${string}`
  | `budget-delete:${string}`
  | 'budgets:order'
  | `goal:${string}`
  | `goal-update:${string}`
  | `goal-action:${string}`
  | `goal-delete:${string}`
  | 'goals:order'
  | `goal-contribution:${string}`
  | `loan:${string}`
  | `loan-action:${string}`
  | `loan-forgive:${string}`
  | `loan-respread:${string}`
  | `loan-repair:${string}`
  | `lost-rows:${string}`
  | `loan-delete:${string}`
  | 'loans:order'
  | `saved-report:${string}`
  | `saved-report-action:${string}`
  | 'saved-reports:order'
  | `tax-rate:${string}`
  | `tax-rate-action:${string}`
  | `tax-filing:${string}`
  | `tax-filing-figures:${string}`
  | `tax-filing-unmark:${string}`
  | `bulk:${string}`
  | `recently-deleted-group:${string}`
  | `recently-deleted:${string}`
  | 'setting:recentlyDeletedRetention'
  | `setting:formatting:${string}`
  | `custom-currency:${string}`
  | 'backup:restore'
  | 'device:clear'
  | 'sync:merge'
  | 'sync:state'
  | 'csv:import'
  | `attachment:${string}`;

export const saveKeys = {
  preference: (key: string): SaveKey => `preference:${key}`,
  mainCurrency: 'setting:mainCurrency',
  /** Confirm also writes Cash and the ready-made Categories, so Set must not replace it. */
  confirmMainCurrency: 'setting:mainCurrency:confirm',
  entry: (id: EntryId): SaveKey => `entry:${id}`,
  transfer: (group: string): SaveKey => `transfer:${group}`,
  account: (id: AccountId): SaveKey => `account:${id}`,
  accountUpdate: (id: AccountId): SaveKey => `account-update:${id}`,
  /** One close or Undo close; one key per action keeps them in order. */
  accountAction: (actionId: string): SaveKey => `account-action:${actionId}`,
  accountDelete: (id: AccountId): SaveKey => `account-delete:${id}`,
  accountMerge: (id: AccountId): SaveKey => `account-merge:${id}`,
  accountPurgeDeleted: (id: AccountId): SaveKey => `account-purge:${id}`,
  accountOrder: 'accounts:order',
  savedTitle: (id: SavedTitleId): SaveKey => `saved-title:${id}`,
  savedTitleDelete: (id: SavedTitleId): SaveKey => `saved-title-delete:${id}`,
  autoAddTitles: 'setting:autoAddTitles',
  cycleStartDay: 'setting:cycleStartDay',
  taxEnabled: 'setting:taxEnabled',
  autoPaySetting: (key: keyof AutoPaySettings): SaveKey => `setting:autoPay:${key}`,
  /** One Pay or Skip, batch or Undo over these Entries; one key per set of ids. */
  resolution: (ids: readonly EntryId[]): SaveKey => `resolution:${[...ids].sort().join(',')}`,
  /** One auto-pay run for a day. */
  autoPay: (today: CivilDate): SaveKey => `auto-pay:${today}`,
  category: (id: CategoryId): SaveKey => `category:${id}`,
  categoryAction: (actionId: string): SaveKey => `category-action:${actionId}`,
  /** A Kind switch, by its Category, or one level move, by a new id. It goes last (`turns.ts`). */
  categoryKind: (id: string): SaveKey => `category-kind:${id}`,
  categoryDelete: (id: CategoryId): SaveKey => `category-delete:${id}`,
  categoryMerge: (id: CategoryId): SaveKey => `category-merge:${id}`,
  suggestedCategories: (actionId: string): SaveKey => `suggested-categories:${actionId}`,
  categoryOrder: 'categories:order',
  book: (id: BookId): SaveKey => `book:${id}`,
  bookAction: (actionId: string): SaveKey => `book-action:${actionId}`,
  bookDelete: (id: BookId): SaveKey => `book-delete:${id}`,
  budget: (id: BudgetId): SaveKey => `budget:${id}`,
  budgetAction: (actionId: string): SaveKey => `budget-action:${actionId}`,
  budgetDelete: (id: BudgetId): SaveKey => `budget-delete:${id}`,
  /** The switch of its limits between Amount and Percent. It goes last (`turns.ts`). */
  budgetLimitMode: (id: BudgetId): SaveKey => `budget-limit-mode:${id}`,
  budgetOrder: 'budgets:order',
  goal: (id: GoalId): SaveKey => `goal:${id}`,
  goalUpdate: (id: GoalId): SaveKey => `goal-update:${id}`,
  goalAction: (actionId: string): SaveKey => `goal-action:${actionId}`,
  goalDelete: (id: GoalId): SaveKey => `goal-delete:${id}`,
  goalOrder: 'goals:order',
  /** One Recurring contribution series for a Goal. */
  goalContribution: (id: GoalId): SaveKey => `goal-contribution:${id}`,
  loan: (id: LoanId): SaveKey => `loan:${id}`,
  loanAction: (actionId: string): SaveKey => `loan-action:${actionId}`,
  /** Forgive and Respread act on all that is left: one key per Loan, so a second press replaces an unsaved first. */
  loanForgive: (id: LoanId): SaveKey => `loan-forgive:${id}`,
  loanRespread: (id: LoanId): SaveKey => `loan-respread:${id}`,
  /** The removal of a second set of Installments; one key per Loan, as above. */
  loanRepair: (id: LoanId): SaveKey => `loan-repair:${id}`,
  /** The removal of Installments without a Loan; one key per group, so both can wait at once. */
  lostRows: (inBin: boolean): SaveKey => `lost-rows:${inBin ? 'in-bin' : 'gone'}`,
  loanDelete: (id: LoanId): SaveKey => `loan-delete:${id}`,
  loanOrder: 'loans:order',
  /** Save Changes of one Saved Report (its whole state); a later save replaces an unsaved earlier one. */
  savedReport: (id: SavedReportId): SaveKey => `saved-report:${id}`,
  /** Create, Rename, delete and Undo are not the whole state: each has its own key. */
  savedReportAction: (actionId: string): SaveKey => `saved-report-action:${actionId}`,
  savedReportOrder: 'saved-reports:order',
  /** A full-state save of one Tax Rate; a later save replaces an unsaved earlier one. */
  taxRate: (id: TaxRateId): SaveKey => `tax-rate:${id}`,
  /** Archive, its Undo and unarchive are not full state, so each has its own key (as Books). */
  taxRateAction: (actionId: string): SaveKey => `tax-rate-action:${actionId}`,
  /** A save of one Tax Filing, new or edited. */
  taxFiling: (id: TaxFilingId): SaveKey => `tax-filing:${id}`,
  /** An edit that also replaces the kept figures; its own key, so an edit without them never drops them. */
  taxFilingFigures: (id: TaxFilingId): SaveKey => `tax-filing-figures:${id}`,
  /** Unmarking one Tax Filing; its own key, so an unmark never replaces an unsaved edit. */
  taxFilingUnmark: (id: TaxFilingId): SaveKey => `tax-filing-unmark:${id}`,
  /** One bulk action over a selection, and its Undo. */
  bulk: (actionId: string): SaveKey => `bulk:${actionId}`,
  /** Undo, or Restore all, for one delete action. */
  recentlyDeletedGroup: (groupId: string): SaveKey => `recently-deleted-group:${groupId}`,
  /** Restore one, or Delete forever, for one bin item. */
  recentlyDeleted: (itemId: string): SaveKey => `recently-deleted:${itemId}`,
  recentlyDeletedEmpty: 'recently-deleted:empty',
  recentlyDeletedPurge: 'recently-deleted:purge',
  recentlyDeletedRetention: 'setting:recentlyDeletedRetention',
  /** Keyed by the fields written, sorted, so two writes share a key only when they write the same fields. */
  formatting: (fields: readonly string[]): SaveKey =>
    `setting:formatting:${[...fields].sort().join(',')}`,
  customCurrency: (id: string): SaveKey => `custom-currency:${id}`,
  backupRestore: 'backup:restore',
  deviceClear: 'device:clear',
  syncMerge: 'sync:merge',
  /** What Sync notes about its own files. */
  syncState: 'sync:state',
  csvImport: 'csv:import',
  /** The link of one upload made after its Entry's save. */
  attachment: (id: string): SaveKey => `attachment:${id}`,
} as const satisfies Record<string, SaveKey | ((key: never) => SaveKey)>;

/**
 * A Backup restore and a merge of Sync leave out the check before the commit (`ledger-check.ts`):
 * each brings rows as they are stored elsewhere, an old wrong row too, so that this check never
 * refuses them. Sync's notes on its files change no row of the ledger.
 */
export const savesUnchecked = (key: SaveKey): boolean =>
  key === saveKeys.backupRestore || key === saveKeys.syncMerge || key === saveKeys.syncState;

/**
 * Tried once, and dropped if that try fails: a write that deletes everything written after it
 * (ADR 0024), a merge, which is planned anew and never sent again with old rows, and Sync's
 * notes, which the next run makes again.
 */
export const triedOnce = (key: SaveKey): boolean =>
  key === saveKeys.backupRestore ||
  key === saveKeys.deviceClear ||
  key === saveKeys.syncMerge ||
  key === saveKeys.syncState;

/** A stored clear also drops the changes that were waiting when it was written. */
export const dropsWaiting = (key: SaveKey): boolean => key === saveKeys.deviceClear;

/**
 * False where two unrelated changes share a key: another file, another series of the same Goal, a
 * later auto-pay run of the day over other rows. Storing one says nothing about the other.
 */
export const namesOneChange = (key: SaveKey): boolean =>
  key !== saveKeys.csvImport &&
  !key.startsWith('goal-contribution:') &&
  !key.startsWith('auto-pay:');

export const NOT_SAVED_TEXT = 'Not saved.';
