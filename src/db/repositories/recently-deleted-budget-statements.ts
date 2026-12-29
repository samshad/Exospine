import {
  type BudgetLimit,
  EXCLUDED_BUDGETS_MAX,
  type RecentlyDeletedItem,
  type UtcMillis,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { BUDGET_COUNT_JOINS, budgetFitWhere } from './budget-side-sql';
import {
  BUDGET_LIMIT_INSERT_SELECT,
  budgetInsertParams,
  budgetInsertSelect,
  limitInsertParams,
} from './budget-row';
import { BIN_EXISTS } from './recently-deleted-row';
import { placeholders, SET_STAMP, type SqlFragment } from './sql-fragment';

type BudgetPayload = Extract<RecentlyDeletedItem['payload'], { type: 'budget' }>;

/** Removes one Category Limit row. The caller adds the marker. */
export const deleteLimitRowStatement = (limit: BudgetLimit): Statement => ({
  sql: 'DELETE FROM budget_category_limits WHERE budget_id = ? AND category_id = ?',
  params: [limit.budgetId, limit.categoryId],
});

/** Removes the Budget, then its Category Limits (by Budget and Category); the Budget goes first. */
export function removeBudgetRowsStatements(payload: BudgetPayload): Statement[] {
  const { budget, limits } = payload;
  return [
    { sql: 'DELETE FROM budgets WHERE id = ?', params: [budget.id] },
    ...limits.map(deleteLimitRowStatement),
  ];
}

/** The Budget row back, only while the bin row exists and no live Budget has its id. */
function guardedBudgetStatement(
  payload: BudgetPayload,
  itemId: string,
  updatedAt: UtcMillis,
): Statement {
  const { budget } = payload;
  return {
    sql: `${budgetInsertSelect()}
      WHERE ${BIN_EXISTS} AND NOT EXISTS (SELECT 1 FROM budgets WHERE id = ?)`,
    params: [
      ...budgetInsertParams(budget),
      budget.sortOrder,
      updatedAt,
      updatedAt,
      itemId,
      budget.id,
    ],
  };
}

/** Every Category Limit back, each only while the bin row exists and its (Budget, Category) is free. */
function guardedLimitStatements(
  payload: BudgetPayload,
  itemId: string,
  updatedAt: UtcMillis,
): Statement[] {
  return payload.limits.map((limit) => ({
    sql: `${BUDGET_LIMIT_INSERT_SELECT}
      WHERE ${BIN_EXISTS} AND NOT EXISTS (
        SELECT 1 FROM budget_category_limits WHERE budget_id = ? AND category_id = ?)`,
    params: [...limitInsertParams(limit, updatedAt), itemId, limit.budgetId, limit.categoryId],
  }));
}

/**
 * The Entry is live (its row is there) and still fits the Budget (`budgetFitWhere`, less its
 * Manual check, since exclusions restore too; archived state is not looked at).
 */
function fitsFragment(budget: BudgetPayload['budget'], itemId: string): SqlFragment {
  const fit = budgetFitWhere(budget);
  return {
    sql: `${BIN_EXISTS} AND EXISTS (SELECT 1 FROM budgets WHERE id = ?)
      AND EXISTS (SELECT 1 FROM entries e ${BUDGET_COUNT_JOINS}
        WHERE e.id = entries.id AND ${fit.sql})`,
    params: [itemId, budget.id, ...fit.params],
  };
}

/** True for an `entries` row whose Manual Budget is not live. */
export const BUDGET_LINK_GONE = `entries.manual_budget_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM budgets WHERE id = entries.manual_budget_id)`;

/**
 * A restored Entry whose Manual Budget is not live drops that link (story 89), so a live
 * Entry never names a missing Budget. A Budget gone for good lands here; so does one in Recently
 * Deleted on the closed-Account path, which asks for the Account only. Restore both puts the
 * Budget back first. Runs right after the Entry insert, while the Entry's bin row exists.
 */
export function dropGoneBudgetLinkStatement(entryId: string, itemId: string): Statement {
  return {
    sql: `UPDATE entries SET manual_budget_id = NULL
      WHERE id = ? AND ${BIN_EXISTS} AND ${BUDGET_LINK_GONE}`,
    params: [entryId, itemId],
  };
}

function linkBackStatements(payload: BudgetPayload, itemId: string, now: UtcMillis): Statement[] {
  const { budget, manualEntryIds, excludedEntryIds } = payload;
  const { sql: fitsSql, params: fits } = fitsFragment(budget, itemId);
  const manual: Statement[] =
    manualEntryIds.length === 0
      ? []
      : [
          {
            sql: `UPDATE entries SET manual_budget_id = ?, ${SET_STAMP}
              WHERE id IN (${placeholders(manualEntryIds.length)}) AND manual_budget_id IS NULL
                AND ${fitsSql}`,
            params: [budget.id, now, ...manualEntryIds, ...fits],
          },
        ];
  const excluded: Statement[] =
    excludedEntryIds.length === 0
      ? []
      : [
          {
            sql: `UPDATE entries SET excluded_budget_ids = json_insert(excluded_budget_ids, '$[#]', ?),
                ${SET_STAMP}
              WHERE id IN (${placeholders(excludedEntryIds.length)})
                AND NOT EXISTS (SELECT 1 FROM json_each(entries.excluded_budget_ids) WHERE value = ?)
                AND json_array_length(entries.excluded_budget_ids) < ?
                AND ${fitsSql}`,
            params: [budget.id, now, ...excludedEntryIds, budget.id, EXCLUDED_BUDGETS_MAX, ...fits],
          },
        ];
  return [...manual, ...excluded];
}

/**
 * Puts a Budget back: the row, its Category Limits, then the Manual and excluded links on the
 * Entries that are still live, free for it and still fit. Undo and a restore from Recently
 * Deleted both come here, so they behave alike.
 */
export function reinsertBudgetRowsStatements(
  payload: BudgetPayload,
  itemId: string,
  updatedAt: UtcMillis,
): Statement[] {
  return [
    guardedBudgetStatement(payload, itemId, updatedAt),
    ...guardedLimitStatements(payload, itemId, updatedAt),
    ...linkBackStatements(payload, itemId, updatedAt),
  ];
}
