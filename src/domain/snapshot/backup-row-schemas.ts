import type { BackupEntryAttachmentRow } from './entry-attachment-row-spec';
import type { BackupSavedReportRow } from './saved-report-row-spec';
import type { BackupTaxFilingRow } from './tax-filing-row-spec';

export interface BackupBookRow {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly colour: number | null;
  readonly icon: string | null;
  readonly sort_order: number;
  readonly is_default: number;
  readonly is_archived: number;
  readonly created_at: number;
  readonly updated_at: number;
}

export interface BackupAccountRow {
  readonly id: string;
  readonly name: string;
  readonly account_type: string;
  readonly last4: string | null;
  readonly currency: string;
  readonly default_book_id: string | null;
  readonly colour: number | null;
  readonly sort_order: number;
  readonly is_default: number;
  readonly is_closed: number;
  readonly created_at: number;
  readonly updated_at: number;
}

export interface BackupSyncedSettingRow {
  readonly key: string;
  readonly value: string;
  readonly updated_at: number;
}

export interface BackupCategoryRow {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly parent_id: string | null;
  readonly colour: number | null;
  readonly icon: string | null;
  readonly emoji: string | null;
  readonly sort_order: number;
  readonly is_archived: number;
  readonly created_at: number;
  readonly updated_at: number;
}

export interface BackupEntryRow {
  readonly id: string;
  readonly account_id: string | null;
  readonly category_id: string | null;
  readonly subcategory_id: string | null;
  readonly kind: string;
  readonly direction: string;
  readonly status: string;
  readonly amount: number;
  readonly currency: string;
  readonly occurred_on: string;
  readonly time_of_day: number | null;
  readonly title: string;
  readonly note: string;
  readonly book_id: string | null;
  readonly tax_rate_id: string | null;
  readonly tax_label: string | null;
  readonly tax_rate: number | null;
  readonly tax_amount: number | null;
  readonly tax_is_manual: number;
  readonly equivalent_amount: number | null;
  readonly equivalent_currency: string | null;
  readonly transfer_group: string | null;
  readonly loan_id: string | null;
  readonly goal_id: string | null;
  readonly manual_budget_id: string | null;
  readonly excluded_budget_ids: string;
  readonly schedule_kind: string | null;
  readonly due_on: string | null;
  readonly repeat_every: number | null;
  readonly repeat_unit: string | null;
  readonly repeat_end_on: string | null;
  readonly next_occurrence_created: number;
  readonly series_id: string | null;
  readonly series_on: string | null;
  readonly series_day: number | null;
  readonly created_at: number;
  readonly updated_at: number;
  readonly tax_filing_id: string | null;
  readonly goal_takes_out: number;
  readonly loan_interest_amount: number | null;
}

export interface BackupSavedTitleRow {
  readonly id: string;
  readonly pattern: string;
  readonly match_mode: string;
  readonly category_id: string;
  readonly subcategory_id: string | null;
  readonly sort_order: number;
  readonly created_at: number;
  readonly updated_at: number;
}

export interface BackupRecentlyDeletedRow {
  readonly id: string;
  readonly group_id: string;
  readonly item_type: string;
  readonly item_id: string;
  readonly rows_json: string;
  readonly title: string;
  readonly amount_minor: number | null;
  readonly currency: string | null;
  readonly entry_date: string | null;
  readonly account_ids: string;
  readonly category_ids: string;
  readonly book_ids: string;
  readonly deleted_at: number;
  readonly created_at: number;
  readonly updated_at: number;
}

export interface BackupDeleteMarkerRow {
  readonly id: string;
  readonly table_name: string;
  readonly row_id: string;
  readonly deleted_at: number;
  readonly created_at: number;
  readonly updated_at: number;
}

export interface BackupCustomCurrencyRow {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly symbol: string;
  readonly exponent: number;
  readonly created_at: number;
  readonly updated_at: number;
}

export interface BackupBudgetRow {
  readonly id: string;
  readonly name: string;
  readonly currency: string;
  readonly book_id: string;
  readonly kind: string;
  readonly side: string;
  readonly amount: number;
  readonly limit_mode: string;
  readonly period_unit: string;
  readonly period_length: number;
  readonly start_date: string;
  readonly end_date: string | null;
  readonly account_ids: string;
  readonly included_category_ids: string;
  readonly excluded_category_ids: string;
  readonly count_balance_corrections: number;
  readonly count_loan_entries: number;
  readonly count_goal_deposits: number;
  readonly colour: number | null;
  readonly is_pinned: number;
  readonly is_archived: number;
  readonly sort_order: number;
  readonly created_at: number;
  readonly updated_at: number;
}

export interface BackupBudgetLimitRow {
  readonly budget_id: string;
  readonly category_id: string;
  readonly limit_amount: number | null;
  readonly limit_share: number | null;
  readonly updated_at: number;
}

export interface BackupGoalRow {
  readonly id: string;
  readonly name: string;
  readonly currency: string;
  readonly target_amount: number;
  readonly target_date: string | null;
  readonly colour: number | null;
  readonly icon: string | null;
  readonly emoji: string | null;
  readonly is_pinned: number;
  readonly is_archived: number;
  readonly sort_order: number;
  readonly created_at: number;
  readonly updated_at: number;
}

export interface BackupLoanRow {
  readonly id: string;
  readonly name: string;
  readonly direction: string;
  readonly principal: number;
  readonly currency: string;
  readonly book_id: string;
  readonly start_mode: string;
  readonly account_id: string | null;
  readonly plan_kind: string;
  readonly installment_count: number | null;
  readonly interval_count: number | null;
  readonly interval_unit: string | null;
  readonly first_due_date: string | null;
  readonly monthly_payment: number | null;
  readonly monthly_payment_is_manual: number;
  readonly counted_category_id: string | null;
  readonly source: string | null;
  readonly product: string | null;
  readonly note: string | null;
  readonly colour: number | null;
  readonly icon: string | null;
  readonly emoji: string | null;
  readonly archived_installment_count: number | null;
  readonly is_pinned: number;
  readonly is_archived: number;
  readonly sort_order: number;
  readonly created_at: number;
  readonly updated_at: number;
  readonly target_date: string | null;
  readonly interest_category_id: string | null;
  readonly installment_payment_amount: number | null;
}

export interface BackupTaxRateRow {
  readonly id: string;
  readonly name: string;
  readonly label: string;
  readonly rate: number;
  readonly is_default: number;
  readonly is_archived: number;
  readonly sort_order: number;
  readonly created_at: number;
  readonly updated_at: number;
}

export interface BackupData {
  readonly books: readonly BackupBookRow[];
  readonly accounts: readonly BackupAccountRow[];
  readonly synced_settings: readonly BackupSyncedSettingRow[];
  readonly categories: readonly BackupCategoryRow[];
  readonly entries: readonly BackupEntryRow[];
  readonly saved_titles: readonly BackupSavedTitleRow[];
  readonly recently_deleted: readonly BackupRecentlyDeletedRow[];
  readonly delete_markers: readonly BackupDeleteMarkerRow[];
  readonly custom_currencies: readonly BackupCustomCurrencyRow[];
  readonly budgets: readonly BackupBudgetRow[];
  readonly budget_category_limits: readonly BackupBudgetLimitRow[];
  readonly goals: readonly BackupGoalRow[];
  readonly loans: readonly BackupLoanRow[];
  readonly tax_rates: readonly BackupTaxRateRow[];
  readonly saved_reports: readonly BackupSavedReportRow[];
  readonly tax_filings: readonly BackupTaxFilingRow[];
  readonly entry_attachments: readonly BackupEntryAttachmentRow[];
}
