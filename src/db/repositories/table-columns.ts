import type { SqlValue } from '../client/db-client';

/** Every stored column of each synced table, in table order: the list the full-row writes read (a Backup takes its columns from its row specs). `entries` and `recently_deleted` keep theirs beside their row readers (`ENTRY_COLUMNS`, `BIN_COLUMNS`). */

export const BOOK_COLUMNS = [
  'id',
  'name',
  'kind',
  'colour',
  'icon',
  'sort_order',
  'is_default',
  'is_archived',
  'created_at',
  'updated_at',
] as const;

export const ACCOUNT_COLUMNS = [
  'id',
  'name',
  'account_type',
  'last4',
  'currency',
  'default_book_id',
  'colour',
  'sort_order',
  'is_default',
  'is_closed',
  'created_at',
  'updated_at',
] as const;

export const SETTING_COLUMNS = ['key', 'value', 'updated_at'] as const;

export const CATEGORY_COLUMNS = [
  'id',
  'name',
  'kind',
  'parent_id',
  'colour',
  'icon',
  'emoji',
  'sort_order',
  'is_archived',
  'created_at',
  'updated_at',
] as const;

export const SAVED_TITLE_COLUMNS = [
  'id',
  'pattern',
  'match_mode',
  'category_id',
  'subcategory_id',
  'sort_order',
  'created_at',
  'updated_at',
] as const;

export const MARKER_COLUMNS = [
  'id',
  'table_name',
  'row_id',
  'deleted_at',
  'created_at',
  'updated_at',
] as const;

export const CUSTOM_CURRENCY_COLUMNS = [
  'id',
  'code',
  'name',
  'symbol',
  'exponent',
  'created_at',
  'updated_at',
] as const;

export const BUDGET_COLUMNS = [
  'id',
  'name',
  'currency',
  'book_id',
  'kind',
  'side',
  'amount',
  'limit_mode',
  'period_unit',
  'period_length',
  'start_date',
  'end_date',
  'account_ids',
  'included_category_ids',
  'excluded_category_ids',
  'count_balance_corrections',
  'count_loan_entries',
  'count_goal_deposits',
  'colour',
  'is_pinned',
  'is_archived',
  'sort_order',
  'created_at',
  'updated_at',
] as const;

export const BUDGET_LIMIT_COLUMNS = [
  'budget_id',
  'category_id',
  'limit_amount',
  'limit_share',
  'updated_at',
] as const;

export const GOAL_COLUMNS = [
  'id',
  'name',
  'currency',
  'target_amount',
  'target_date',
  'colour',
  'icon',
  'emoji',
  'is_pinned',
  'is_archived',
  'sort_order',
  'created_at',
  'updated_at',
] as const;

export const LOAN_COLUMNS = [
  'id',
  'name',
  'direction',
  'principal',
  'currency',
  'book_id',
  'start_mode',
  'account_id',
  'plan_kind',
  'installment_count',
  'interval_count',
  'interval_unit',
  'first_due_date',
  'monthly_payment',
  'monthly_payment_is_manual',
  'counted_category_id',
  'source',
  'product',
  'note',
  'colour',
  'icon',
  'emoji',
  'archived_installment_count',
  'is_pinned',
  'is_archived',
  'sort_order',
  'created_at',
  'updated_at',
  // Added by 0331 and 0333: a column added later sits last in the table.
  'target_date',
  'interest_category_id',
  'installment_payment_amount',
] as const;

export const TAX_RATE_COLUMNS = [
  'id',
  'name',
  'label',
  'rate',
  'is_default',
  'is_archived',
  'sort_order',
  'created_at',
  'updated_at',
] as const;

export const TAX_FILING_COLUMNS = [
  'id',
  'period_start',
  'period_end',
  'filed_on',
  'tax_label',
  'book_id',
  'note',
  'created_at',
  'updated_at',
  'filed_figures',
] as const;

export const SAVED_REPORT_COLUMNS = [
  'id',
  'name',
  'filter',
  'sort_order',
  'created_at',
  'updated_at',
] as const;

export const ATTACHMENT_COLUMNS = [
  'id',
  'entry_id',
  'drive_file_id',
  'file_name',
  'media_type',
  'size',
  'created_at',
  'updated_at',
] as const;

/** A read's column list: the stored columns without the row stamps, joined for a SELECT. */
export function readColumns(columns: readonly string[]): string {
  return columns.filter((column) => column !== 'created_at' && column !== 'updated_at').join(', ');
}

/** A stored row from a column list and the values bound in the same order. */
export function columnRow(
  columns: readonly string[],
  values: readonly SqlValue[],
): Record<string, SqlValue> {
  return Object.fromEntries(columns.map((column, index) => [column, values[index] ?? null]));
}
