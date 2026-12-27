import type { Budget } from '@/domain';

import { scopeFragment } from './book-scope-sql';
import type { SqlFragment } from './sql-fragment';

/** The join `budgetCountWhere` and `BUDGET_SIDE` read; follow `FROM entries e`. */
export const BUDGET_COUNT_JOINS = 'LEFT JOIN categories c ON c.id = e.category_id';

/** The Side an Entry counts on: its Category's Kind, else its Direction (as `sideOfFacts`). */
export const BUDGET_SIDE = `COALESCE(c.kind, CASE e.direction WHEN 'outflow' THEN 'expense' ELSE 'income' END)`;

/** What an Entry adds on its Side: its amount, or minus it for a Refund (as `budgetSignedAmount`). */
export const BUDGET_SIGNED_AMOUNT = `CASE WHEN (e.direction = 'outflow') = (${BUDGET_SIDE} = 'expense') THEN e.amount ELSE -e.amount END`;

/**
 * Whether an Entry can belong to the Budget at all: its currency, Book (no Book reads as Home) and
 * Side match and it is no Transfer and no tax settlement. The one SQL form of that fit, over `entries e` with
 * `BUDGET_COUNT_JOINS`; both the counting rule and the restore link-back read it. It lives here,
 * not in `budget-count-sql.ts`, so the restore path does not pull the counting module eager.
 */
export function budgetFitWhere(budget: Pick<Budget, 'bookId' | 'currency' | 'side'>): SqlFragment {
  const book = scopeFragment({ kind: 'one', bookId: budget.bookId });
  return {
    sql: `e.currency = ? AND ${book?.sql ?? '1'} AND e.kind NOT IN ('transfer', 'tax-settlement') AND ${BUDGET_SIDE} = ?`,
    params: [budget.currency, ...(book?.params ?? []), budget.side],
  };
}
