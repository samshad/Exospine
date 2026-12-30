import type {
  BackupBudgetLimitRow,
  BackupBudgetRow,
  BackupGoalRow,
  BackupLoanRow,
  BackupSavedTitleRow,
  BackupTaxRateRow,
} from '../../../snapshot/backup-row-schemas';
import type { BackupSavedReportRow, BackupTaxFilingRow } from '../../../snapshot/backup-schema';

export function budgetRow(over: Partial<BackupBudgetRow> = {}): BackupBudgetRow {
  return {
    id: 'b-1',
    name: 'Groceries',
    currency: 'CAD',
    book_id: 'home',
    kind: 'automatic',
    side: 'expense',
    amount: 50000,
    limit_mode: 'fixed',
    period_unit: 'month',
    period_length: 1,
    start_date: '2026-01-01',
    end_date: null,
    account_ids: '["default"]',
    included_category_ids: '[]',
    excluded_category_ids: '[]',
    count_balance_corrections: 0,
    count_loan_entries: 0,
    count_goal_deposits: 0,
    colour: null,
    is_pinned: 0,
    is_archived: 0,
    sort_order: 0,
    created_at: 100,
    updated_at: 100,
    ...over,
  };
}

export function budgetLimitRow(over: Partial<BackupBudgetLimitRow> = {}): BackupBudgetLimitRow {
  return {
    budget_id: 'b-1',
    category_id: 'cat-1',
    limit_amount: 10000,
    limit_share: null,
    updated_at: 100,
    ...over,
  };
}

export function goalRow(over: Partial<BackupGoalRow> = {}): BackupGoalRow {
  return {
    id: 'g-1',
    name: 'Trip',
    currency: 'CAD',
    target_amount: 100000,
    target_date: null,
    colour: null,
    icon: null,
    emoji: null,
    is_pinned: 0,
    is_archived: 0,
    sort_order: 0,
    created_at: 100,
    updated_at: 100,
    ...over,
  };
}

export function loanRow(over: Partial<BackupLoanRow> = {}): BackupLoanRow {
  return {
    id: 'l-1',
    name: 'Car Loan',
    direction: 'borrowed',
    principal: 100000,
    currency: 'CAD',
    book_id: 'home',
    start_mode: 'account',
    account_id: 'default',
    plan_kind: 'even',
    installment_count: 10,
    interval_count: 1,
    interval_unit: 'month',
    first_due_date: '2026-04-01',
    monthly_payment: 10000,
    monthly_payment_is_manual: 0,
    counted_category_id: null,
    source: null,
    product: null,
    note: null,
    colour: null,
    icon: null,
    emoji: null,
    archived_installment_count: null,
    is_pinned: 0,
    is_archived: 0,
    sort_order: 0,
    created_at: 100,
    updated_at: 100,
    target_date: null,
    interest_category_id: null,
    installment_payment_amount: null,
    ...over,
  };
}

export function savedTitleRow(over: Partial<BackupSavedTitleRow> = {}): BackupSavedTitleRow {
  return {
    id: 'st-1',
    pattern: 'coffee',
    match_mode: 'contains',
    category_id: 'cat-1',
    subcategory_id: null,
    sort_order: 0,
    created_at: 100,
    updated_at: 100,
    ...over,
  };
}

export function taxRateRow(over: Partial<BackupTaxRateRow> = {}): BackupTaxRateRow {
  return {
    id: 'tr-1',
    name: 'HST',
    label: 'HST',
    rate: 1300,
    is_default: 0,
    is_archived: 0,
    sort_order: 0,
    created_at: 100,
    updated_at: 100,
    ...over,
  };
}

export function savedReportRow(over: Partial<BackupSavedReportRow> = {}): BackupSavedReportRow {
  return {
    id: 'sr-1',
    name: 'Monthly',
    filter: JSON.stringify({ accountIds: ['default'] }),
    sort_order: 0,
    created_at: 100,
    updated_at: 100,
    ...over,
  };
}

export function taxFilingRow(over: Partial<BackupTaxFilingRow> = {}): BackupTaxFilingRow {
  return {
    id: 'tf-1',
    period_start: '2026-01-01',
    period_end: '2026-03-31',
    filed_on: '2026-04-10',
    tax_label: 'HST',
    book_id: 'biz-1',
    note: null,
    created_at: 100,
    updated_at: 100,
    filed_figures: null,
    ...over,
  };
}
