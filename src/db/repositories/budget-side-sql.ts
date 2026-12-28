import type { Budget } from '@/domain';

import { scopeFragment } from './book-scope-sql';
import { COUNTED_AMOUNT_SQL } from './counted-amount-sql';
import { LOAN_PART_SQL } from './loan-part-sql';
import type { SqlFragment } from './sql-fragment';

/**
 * The one or two parts a Budget reads in a row, as `budgetParts`: part 1 is the Loan part of a
 * Loan Payment with interest. A row without interest has part 0 only.
 */
const BUDGET_PARTS = '(SELECT 0 AS loan_part UNION ALL SELECT 1) p';
const PART_EXISTS = '(p.loan_part = 0 OR e.loan_interest_amount < e.amount)';

/** The Category of a part; the Loan part has none. */
export const PART_CATEGORY = 'CASE WHEN p.loan_part = 1 THEN NULL ELSE e.category_id END';
export const PART_SUBCATEGORY = 'CASE WHEN p.loan_part = 1 THEN NULL ELSE e.subcategory_id END';

const PART_AMOUNT = `CASE WHEN p.loan_part = 1 THEN ${LOAN_PART_SQL} ELSE ${COUNTED_AMOUNT_SQL} END`;

const CATEGORY_JOIN = `LEFT JOIN categories c ON c.id = ${PART_CATEGORY}`;

/**
 * The joins `budgetCountWhere` and `BUDGET_SIDE` read; follow `FROM entries e`. They give one row
 * per part; `CROSS JOIN` keeps `entries` the outer loop, so its date index is still used.
 */
export const BUDGET_COUNT_JOINS = `CROSS JOIN ${BUDGET_PARTS} ON ${PART_EXISTS} ${CATEGORY_JOIN}`;

/** `where`, true of some part of the row `e`: for a list, which shows the row once. */
export function anyPartWhere(where: SqlFragment): SqlFragment {
  return {
    sql: `EXISTS (SELECT 1 FROM ${BUDGET_PARTS} ${CATEGORY_JOIN} WHERE ${PART_EXISTS} AND ${where.sql})`,
    params: where.params,
  };
}

/** The Side an Entry counts on: its Category's Kind, else its Direction (as `sideOfFacts`). */
export const BUDGET_SIDE = `COALESCE(c.kind, CASE e.direction WHEN 'outflow' THEN 'expense' ELSE 'income' END)`;

/** What a part adds on its Side: its amount, or minus it for a Refund (as `budgetSignedAmount`). */
export const BUDGET_SIGNED_AMOUNT = `CASE WHEN (e.direction = 'outflow') = (${BUDGET_SIDE} = 'expense') THEN ${PART_AMOUNT} ELSE -(${PART_AMOUNT}) END`;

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
