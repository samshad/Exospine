import type { Entry } from '@/domain';

/** An Entry field an edit may write: never the id or the stamps. */
export type EntryEditField = Exclude<keyof Entry, 'id' | 'createdAt' | 'updatedAt'>;

/** An edit's field list: at least one field, so the edit statement never has nothing to set. */
export type EntryEditFields = readonly [EntryEditField, ...EntryEditField[]];

/** Every `entries` column, in the order `entryParams` lists the values. */
export const ENTRY_COLUMNS = [
  'id',
  'account_id',
  'category_id',
  'subcategory_id',
  'kind',
  'direction',
  'status',
  'amount',
  'currency',
  'occurred_on',
  'time_of_day',
  'title',
  'note',
  'book_id',
  'tax_rate_id',
  'tax_label',
  'tax_rate',
  'tax_amount',
  'tax_is_manual',
  'equivalent_amount',
  'equivalent_currency',
  'transfer_group',
  'loan_id',
  'goal_id',
  'manual_budget_id',
  'excluded_budget_ids',
  'schedule_kind',
  'due_on',
  'repeat_every',
  'repeat_unit',
  'repeat_end_on',
  'next_occurrence_created',
  'series_id',
  'series_on',
  'series_day',
  'created_at',
  'updated_at',
  'goal_takes_out',
  'tax_filing_id',
] as const;

export const ENTRY_SELECT = ENTRY_COLUMNS.join(', ');

/** The stored column each editable field writes: the edit statement's field-to-column map. */
export const ENTRY_EDIT_COLUMNS: Readonly<Record<EntryEditField, (typeof ENTRY_COLUMNS)[number]>> =
  {
    accountId: 'account_id',
    categoryId: 'category_id',
    subcategoryId: 'subcategory_id',
    kind: 'kind',
    direction: 'direction',
    status: 'status',
    amount: 'amount',
    currency: 'currency',
    occurredOn: 'occurred_on',
    timeOfDay: 'time_of_day',
    title: 'title',
    note: 'note',
    bookId: 'book_id',
    taxRateId: 'tax_rate_id',
    taxLabel: 'tax_label',
    taxRate: 'tax_rate',
    taxAmount: 'tax_amount',
    taxIsManual: 'tax_is_manual',
    equivalentAmount: 'equivalent_amount',
    equivalentCurrency: 'equivalent_currency',
    transferGroup: 'transfer_group',
    loanId: 'loan_id',
    goalId: 'goal_id',
    manualBudgetId: 'manual_budget_id',
    excludedBudgetIds: 'excluded_budget_ids',
    scheduleKind: 'schedule_kind',
    dueOn: 'due_on',
    repeatEvery: 'repeat_every',
    repeatUnit: 'repeat_unit',
    repeatEndOn: 'repeat_end_on',
    nextOccurrenceCreated: 'next_occurrence_created',
    seriesId: 'series_id',
    seriesOn: 'series_on',
    seriesDay: 'series_day',
    taxFilingId: 'tax_filing_id',
    goalTakesOut: 'goal_takes_out',
  };
