import {
  type AccountId,
  type Budget,
  BUDGET_KINDS,
  type BudgetLimit,
  type CategoryId,
  CATEGORY_KINDS,
  LIMIT_MODES,
  minorUnits,
  oneOf,
  parseAccountId,
  parseBookId,
  parseBudgetId,
  parseCategoryId,
  parseCivilDate,
  parseCurrencyCode,
  REPEAT_UNITS,
} from '@/domain';

import type { SqlValue } from '../client/db-client';
import { jsonStringList } from './entry-row';
import type { ColumnKind } from './json-guards';
import { placeholders } from './sql-fragment';
import { BUDGET_COLUMNS, BUDGET_LIMIT_COLUMNS, columnRow, readColumns } from './table-columns';

export interface BudgetRow extends Record<string, SqlValue> {
  id: string;
  name: string;
  currency: string;
  book_id: string;
  kind: string;
  side: string;
  amount: number;
  limit_mode: string;
  period_unit: string;
  period_length: number;
  start_date: string;
  end_date: string | null;
  account_ids: string;
  included_category_ids: string;
  excluded_category_ids: string;
  count_balance_corrections: number;
  count_loan_entries: number;
  count_goal_deposits: number;
  colour: number | null;
  is_pinned: number;
  is_archived: number;
  sort_order: number;
}

export interface BudgetLimitRow extends Record<string, SqlValue> {
  budget_id: string;
  category_id: string;
  limit_amount: number | null;
  limit_share: number | null;
}

/** The stored columns a read needs, in the order of `BUDGET_COLUMNS` without the two stamps. */
export const BUDGET_SELECT = readColumns(BUDGET_COLUMNS);

function ids<T>(text: string, parse: (id: string) => { ok: true; value: T } | { ok: false }): T[] {
  return jsonStringList(text).flatMap((id) => {
    const parsed = parse(id);
    return parsed.ok ? [parsed.value] : [];
  });
}

/** The only place that knows the budgets column names; null if the row is unreadable. */
export function rowToBudget(row: BudgetRow): Budget | null {
  const id = parseBudgetId(row.id);
  const currency = parseCurrencyCode(row.currency);
  const bookId = parseBookId(row.book_id);
  const amount = minorUnits(row.amount);
  const startDate = parseCivilDate(row.start_date);
  const endDate = row.end_date === null ? null : parseCivilDate(row.end_date);
  const kind = oneOf(BUDGET_KINDS, row.kind);
  const side = oneOf(CATEGORY_KINDS, row.side);
  const limitMode = oneOf(LIMIT_MODES, row.limit_mode);
  const periodUnit = row.period_unit === 'custom' ? 'custom' : oneOf(REPEAT_UNITS, row.period_unit);
  if (!id.ok || !currency.ok || !bookId.ok || !amount.ok || !startDate.ok) return null;
  if (endDate !== null && !endDate.ok) return null;
  if (kind === null || side === null || limitMode === null || periodUnit === null) return null;
  return {
    id: id.value,
    name: row.name,
    currency: currency.value,
    bookId: bookId.value,
    kind,
    side,
    amount: amount.value,
    limitMode,
    periodUnit,
    periodLength: row.period_length,
    startDate: startDate.value,
    endDate: endDate === null ? null : endDate.value,
    accountIds: ids<AccountId>(row.account_ids, parseAccountId),
    includedCategoryIds: ids<CategoryId>(row.included_category_ids, parseCategoryId),
    excludedCategoryIds: ids<CategoryId>(row.excluded_category_ids, parseCategoryId),
    countBalanceCorrections: row.count_balance_corrections === 1,
    countLoanEntries: row.count_loan_entries === 1,
    countGoalDeposits: row.count_goal_deposits === 1,
    colour: row.colour,
    isPinned: row.is_pinned === 1,
    isArchived: row.is_archived === 1,
    sortOrder: row.sort_order,
  };
}

/** The `budget_category_limits` columns a read needs: the stored columns without the stamp. */
export const BUDGET_LIMIT_SELECT = readColumns(BUDGET_LIMIT_COLUMNS);

/** A limit row as a domain `BudgetLimit`; null if unreadable. */
export function rowToBudgetLimit(row: BudgetLimitRow): BudgetLimit | null {
  const budgetId = parseBudgetId(row.budget_id);
  const categoryId = parseCategoryId(row.category_id);
  const amount = row.limit_amount === null ? null : minorUnits(row.limit_amount);
  if (!budgetId.ok || !categoryId.ok || (amount !== null && !amount.ok)) return null;
  const limitAmount = amount === null ? null : amount.value;
  return {
    budgetId: budgetId.value,
    categoryId: categoryId.value,
    limitAmount,
    limitShare: row.limit_share,
  };
}

const flag = (on: boolean): number => (on ? 1 : 0);

/** The editable fields in the order the create and update statements bind them. */
export function budgetEditParams(budget: Budget): SqlValue[] {
  return [
    budget.name,
    budget.currency,
    budget.bookId,
    budget.kind,
    budget.side,
    budget.amount,
    budget.periodUnit,
    budget.periodLength,
    budget.startDate,
    budget.endDate,
    JSON.stringify(budget.accountIds),
    JSON.stringify(budget.includedCategoryIds),
    JSON.stringify(budget.excludedCategoryIds),
    flag(budget.countBalanceCorrections),
    flag(budget.countLoanEntries),
    flag(budget.countGoalDeposits),
    budget.colour,
    flag(budget.isPinned),
  ];
}

/** The columns `budgetEditParams` binds, in the same order. */
export const BUDGET_EDIT_COLUMNS = [
  'name',
  'currency',
  'book_id',
  'kind',
  'side',
  'amount',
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
] as const;

/** What each stored `budgets` column holds: text or a number, `?` when it may also be null. */
export const BUDGET_COLUMN_KINDS: Record<keyof BudgetRow, ColumnKind> = {
  id: 'text',
  name: 'text',
  currency: 'text',
  book_id: 'text',
  kind: 'text',
  side: 'text',
  amount: 'number',
  limit_mode: 'text',
  period_unit: 'text',
  period_length: 'number',
  start_date: 'text',
  end_date: 'text?',
  account_ids: 'text',
  included_category_ids: 'text',
  excluded_category_ids: 'text',
  count_balance_corrections: 'number',
  count_loan_entries: 'number',
  count_goal_deposits: 'number',
  colour: 'number?',
  is_pinned: 'number',
  is_archived: 'number',
  sort_order: 'number',
};

/** The same for a stored `budget_category_limits` row. */
export const BUDGET_LIMIT_COLUMN_KINDS: Record<keyof BudgetLimitRow, ColumnKind> = {
  budget_id: 'text',
  category_id: 'text',
  limit_amount: 'number?',
  limit_share: 'number?',
};

/** The Budget as a stored `budgets` row, so reading it back reuses `rowToBudget`. */
export function budgetSnapshot(budget: Budget): Record<string, SqlValue> {
  return {
    id: budget.id,
    ...columnRow(BUDGET_EDIT_COLUMNS, budgetEditParams(budget)),
    limit_mode: budget.limitMode,
    is_archived: flag(budget.isArchived),
    sort_order: budget.sortOrder,
  };
}

/** The Category Limit as a stored `budget_category_limits` row (no stamp), for `rowToBudgetLimit`. */
export const limitSnapshot = (limit: BudgetLimit): Record<string, SqlValue> => ({
  budget_id: limit.budgetId,
  category_id: limit.categoryId,
  limit_amount: limit.limitAmount,
  limit_share: limit.limitShare,
});

/** The `budgets` INSERT up to its SELECT list: id, the editable columns, limit mode, archive flag, order and the two stamps (`sortOrderSql` stands in for the order placeholder). */
export function budgetInsertSelect(sortOrderSql = '?'): string {
  const columns = ['id', ...BUDGET_EDIT_COLUMNS, 'limit_mode', 'is_archived', 'sort_order'];
  return `INSERT INTO budgets (${columns.join(', ')}, created_at, updated_at)
      SELECT ?, ${placeholders(BUDGET_EDIT_COLUMNS.length)}, ?, ?, ${sortOrderSql}, ?, ?`;
}

/** The leading values of `budgetInsertSelect`: id, the editable fields, limit mode and archive flag. */
export function budgetInsertParams(budget: Budget): SqlValue[] {
  return [budget.id, ...budgetEditParams(budget), budget.limitMode, flag(budget.isArchived)];
}

/** The `budget_category_limits` INSERT up to its SELECT list (the stamp is the last value). */
export const BUDGET_LIMIT_INSERT_SELECT = `INSERT INTO budget_category_limits (${BUDGET_LIMIT_COLUMNS.join(', ')})
      SELECT ${placeholders(BUDGET_LIMIT_COLUMNS.length)}`;

/** The values of `BUDGET_LIMIT_INSERT_SELECT`: Budget, Category, amount, share, then the stamp. */
export const limitInsertParams = (limit: BudgetLimit, updatedAt: number): SqlValue[] => [
  limit.budgetId,
  limit.categoryId,
  limit.limitAmount,
  limit.limitShare,
  updatedAt,
];
