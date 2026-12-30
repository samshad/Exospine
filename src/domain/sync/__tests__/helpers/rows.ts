import type {
  BackupAccountRow,
  BackupBookRow,
  BackupCategoryRow,
  BackupCustomCurrencyRow,
  BackupDeleteMarkerRow,
  BackupEntryRow,
  BackupRecentlyDeletedRow,
  BackupSyncedSettingRow,
} from '../../../snapshot/backup-schema';

export function bookRow(over: Partial<BackupBookRow> = {}): BackupBookRow {
  return {
    id: 'home',
    name: 'Home',
    kind: 'home',
    colour: null,
    icon: null,
    sort_order: 0,
    is_default: 1,
    is_archived: 0,
    created_at: 0,
    updated_at: 0,
    ...over,
  };
}

export function accountRow(over: Partial<BackupAccountRow> = {}): BackupAccountRow {
  return {
    id: 'default',
    name: 'Cash',
    account_type: 'cash',
    last4: null,
    currency: 'CAD',
    default_book_id: null,
    colour: null,
    sort_order: 0,
    is_default: 1,
    is_closed: 0,
    created_at: 100,
    updated_at: 100,
    ...over,
  };
}

export function categoryRow(over: Partial<BackupCategoryRow> = {}): BackupCategoryRow {
  return {
    id: 'cat-1',
    name: 'Food',
    kind: 'expense',
    parent_id: null,
    colour: null,
    icon: null,
    emoji: null,
    sort_order: 0,
    is_archived: 0,
    created_at: 100,
    updated_at: 100,
    ...over,
  };
}

export function settingRow(key: string, value: string, updated_at = 100): BackupSyncedSettingRow {
  return { key, value, updated_at };
}

export function entryRow(over: Partial<BackupEntryRow> = {}): BackupEntryRow {
  return {
    id: 'e-1',
    account_id: 'default',
    category_id: 'cat-1',
    subcategory_id: null,
    kind: 'standard',
    direction: 'outflow',
    status: 'posted',
    amount: 1000,
    currency: 'CAD',
    occurred_on: '2026-03-01',
    time_of_day: null,
    title: 'Coffee',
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
    created_at: 100,
    updated_at: 100,
    tax_filing_id: null,
    goal_takes_out: 0,
    loan_interest_amount: null,
    ...over,
  };
}

export function transferPair(
  group: string,
  outId: string,
  inId: string,
  stamp: number,
  over: Partial<BackupEntryRow> = {},
): [BackupEntryRow, BackupEntryRow] {
  const base: Partial<BackupEntryRow> = {
    kind: 'transfer',
    category_id: null,
    transfer_group: group,
    created_at: stamp,
    updated_at: stamp,
    ...over,
  };
  return [
    entryRow({ ...base, id: outId, direction: 'outflow', account_id: 'default' }),
    entryRow({ ...base, id: inId, direction: 'inflow', account_id: 'acc-2' }),
  ];
}

export function markerRow(
  table_name: string,
  row_id: string,
  deleted_at: number,
  id = `m-${table_name}-${row_id}-${String(deleted_at)}`,
): BackupDeleteMarkerRow {
  return {
    id,
    table_name,
    row_id,
    deleted_at,
    created_at: deleted_at,
    updated_at: deleted_at,
  };
}

export function recentlyDeletedRow(
  over: Partial<BackupRecentlyDeletedRow> = {},
): BackupRecentlyDeletedRow {
  return {
    id: 'rd-1',
    group_id: 'grp-1',
    item_type: 'entry',
    item_id: 'e-1',
    rows_json: '{}',
    title: 'Coffee',
    amount_minor: 1000,
    currency: 'CAD',
    entry_date: '2026-03-01',
    account_ids: '["default"]',
    category_ids: '["cat-1"]',
    book_ids: '["home"]',
    deleted_at: 200,
    created_at: 200,
    updated_at: 200,
    ...over,
  };
}

export function currencyRow(over: Partial<BackupCustomCurrencyRow> = {}): BackupCustomCurrencyRow {
  return {
    id: 'cc-1',
    code: 'XBT',
    name: 'Bitcoin',
    symbol: 'B',
    exponent: 2,
    created_at: 100,
    updated_at: 100,
    ...over,
  };
}
