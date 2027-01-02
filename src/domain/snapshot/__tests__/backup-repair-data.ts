import { expect } from 'vitest';
import { repairBackupLinks, type BackupData } from '../backup-schema';

/** Whole rows of a made-up Backup, and the one check every repair case makes. */

const stamps = { created_at: 1000, updated_at: 2000 };

type Row<T extends keyof BackupData> = BackupData[T][number];

export const category = (
  id: string,
  parent_id: string | null = null,
  over: Partial<Row<'categories'>> = {},
): Row<'categories'> => ({
  id,
  name: id,
  kind: 'expense',
  parent_id,
  colour: null,
  icon: null,
  emoji: null,
  sort_order: 0,
  is_archived: 0,
  ...stamps,
  ...over,
});

export const entry = (id: string, over: Partial<Row<'entries'>> = {}): Row<'entries'> => ({
  id,
  account_id: 'cash',
  category_id: 'food',
  subcategory_id: null,
  kind: 'standard',
  direction: 'outflow',
  status: 'posted',
  amount: 5000,
  currency: 'CAD',
  occurred_on: '2026-12-14',
  time_of_day: null,
  title: 'Grocery',
  note: '',
  book_id: 'home',
  tax_rate_id: null,
  tax_label: null,
  tax_rate: null,
  tax_amount: null,
  tax_is_manual: 0,
  equivalent_amount: null,
  equivalent_currency: null,
  transfer_group: null,
  loan_id: null,
  goal_id: null,
  manual_budget_id: null,
  excluded_budget_ids: '[]',
  schedule_kind: null,
  due_on: null,
  repeat_every: null,
  repeat_unit: null,
  repeat_end_on: null,
  next_occurrence_created: 0,
  series_id: null,
  series_on: null,
  series_day: null,
  tax_filing_id: null,
  goal_takes_out: 0,
  loan_interest_amount: null,
  ...stamps,
  ...over,
});

export const savedTitle = (
  id: string,
  category_id: string,
  subcategory_id: string | null = null,
): Row<'saved_titles'> => ({
  id,
  pattern: id,
  match_mode: 'contains',
  category_id,
  subcategory_id,
  sort_order: 0,
  ...stamps,
});

export const binned = (
  item_type: string,
  item_id: string,
  category_ids = '[]',
): Row<'recently_deleted'> => ({
  id: `bin-${item_type}-${item_id}`,
  group_id: `group-${item_id}`,
  item_type,
  item_id,
  rows_json: '[]',
  title: item_id,
  amount_minor: null,
  currency: null,
  entry_date: null,
  account_ids: '[]',
  category_ids,
  book_ids: '[]',
  deleted_at: 3000,
  ...stamps,
});

export const marker = (table_name: string, row_id: string): Row<'delete_markers'> => ({
  id: `marker-${table_name}-${row_id}`,
  table_name,
  row_id,
  deleted_at: 3000,
  ...stamps,
});

export const budget = (id: string): Row<'budgets'> => ({
  id,
  name: id,
  currency: 'CAD',
  book_id: 'home',
  kind: 'automatic',
  side: 'expense',
  amount: 60000,
  limit_mode: 'fixed',
  period_unit: 'monthly',
  period_length: 1,
  start_date: '2026-01-01',
  end_date: null,
  account_ids: '[]',
  included_category_ids: '[]',
  excluded_category_ids: '[]',
  count_balance_corrections: 0,
  count_loan_entries: 0,
  count_goal_deposits: 0,
  colour: null,
  is_pinned: 1,
  is_archived: 0,
  sort_order: 0,
  ...stamps,
});

export const limit = (budget_id: string, category_id: string): Row<'budget_category_limits'> => ({
  budget_id,
  category_id,
  limit_amount: 1000,
  limit_share: null,
  updated_at: 2000,
});

/** A healthy file with a main Category `food`, its Subcategory `coffee` and another main `fun`. */
export const backup = (over: Partial<BackupData> = {}): BackupData => ({
  books: [
    {
      id: 'home',
      name: 'Home',
      kind: 'personal',
      colour: null,
      icon: null,
      sort_order: 0,
      is_default: 1,
      is_archived: 0,
      ...stamps,
    },
  ],
  accounts: [
    {
      id: 'cash',
      name: 'Cash',
      account_type: 'cash',
      last4: null,
      currency: 'CAD',
      default_book_id: 'home',
      colour: null,
      sort_order: 0,
      is_default: 1,
      is_closed: 0,
      ...stamps,
    },
  ],
  synced_settings: [],
  categories: [category('food'), category('coffee', 'food'), category('fun')],
  entries: [],
  saved_titles: [],
  recently_deleted: [],
  delete_markers: [],
  custom_currencies: [],
  budgets: [],
  budget_category_limits: [],
  goals: [],
  loans: [],
  tax_rates: [],
  saved_reports: [],
  tax_filings: [],
  entry_attachments: [],
  ...over,
});

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/** Repairs a frozen copy: only the tables in `changed` differ, and the count is `count`. */
export function expectRepair(input: BackupData, changed: Partial<BackupData>, count: number): void {
  const given = deepFreeze(JSON.parse(JSON.stringify(input)) as BackupData);
  const result = repairBackupLinks(given);
  expect(result).toEqual({ data: { ...input, ...changed }, repairedCount: count });
  expect(given).toEqual(input);
}
