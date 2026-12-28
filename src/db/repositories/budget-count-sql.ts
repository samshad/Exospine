import {
  type Budget,
  budgetSpan,
  type BudgetPeriod,
  type BudgetPolicy,
  ENTRY_KINDS,
  mayHaveSchedule,
} from '@/domain';

import { anyPartWhere, budgetFitWhere, PART_CATEGORY, PART_SUBCATEGORY } from './budget-side-sql';
import { placeholders, type SqlFragment, wherePart } from './sql-fragment';

const plain = (sql: string, params: FragmentParams = []): SqlFragment => ({ sql, params });
type FragmentParams = SqlFragment['params'];

/** Read from `mayHaveSchedule` itself, so no second list can differ from it. */
const NEVER_SCHEDULED = ENTRY_KINDS.filter((kind) => !mayHaveSchedule(kind));

function listed(columns: readonly string[], ids: readonly string[], negate: boolean): SqlFragment {
  const any = columns.map((column) => `COALESCE(${column}, '') IN (${placeholders(ids.length)})`);
  const sql = `(${any.join(' OR ')})`;
  return {
    sql: negate ? `NOT ${sql}` : sql,
    params: columns.flatMap(() => ids),
  };
}

function scope(budget: Budget): SqlFragment[] {
  if (budget.kind === 'manual') return [plain('e.manual_budget_id = ?', [budget.id])];
  const categories = [PART_CATEGORY, PART_SUBCATEGORY];
  const parts: SqlFragment[] = [];
  if (budget.excludedCategoryIds.length > 0)
    parts.push(listed(categories, budget.excludedCategoryIds, true));
  if (budget.includedCategoryIds.length > 0)
    parts.push(listed(categories, budget.includedCategoryIds, false));
  if (budget.accountIds.length > 0)
    parts.push(
      plain(`e.account_id IN (${placeholders(budget.accountIds.length)})`, budget.accountIds),
    );
  return parts;
}

type Window = Pick<BudgetPeriod, 'from' | 'to'>;

const windowWhere = (window: Window): SqlFragment =>
  plain('e.occurred_on >= ? AND e.occurred_on <= ?', [window.from, window.to]);

/**
 * `where` as a list reads it, one row per Entry over `entries e` alone. The period also stands
 * outside the parts, for the date index.
 */
export function oncePerEntryWhere(window: Window, where: SqlFragment): SqlFragment {
  return wherePart(windowWhere(window), anyPartWhere(where));
}

function countWhere(budget: Budget, window: Window, status: SqlFragment): SqlFragment {
  const parts: (SqlFragment | null)[] = [
    budgetFitWhere(budget),
    windowWhere(window),
    budget.countBalanceCorrections ? null : plain("e.kind <> 'balance-correction'"),
    // A waiting row of a kind that never has a schedule never counts, the opt-in or not.
    plain(
      `NOT (e.kind IN (${placeholders(NEVER_SCHEDULED.length)}) AND e.status = 'scheduled')`,
      NEVER_SCHEDULED,
    ),
    budget.countLoanEntries
      ? null
      : plain(`(e.loan_id IS NULL OR (e.kind = 'loan-payment' AND ${PART_CATEGORY} IS NOT NULL))`),
    budget.countGoalDeposits ? null : plain('e.goal_id IS NULL'),
    plain('NOT EXISTS (SELECT 1 FROM json_each(e.excluded_budget_ids) WHERE value = ?)', [
      budget.id,
    ]),
    status,
    ...scope(budget),
  ];
  return wherePart(...parts);
}

/**
 * The counting rule of `budgetCounts` (02 §4.6.1 to 4.6.3) as one SQL condition over `entries e`
 * with `BUDGET_COUNT_JOINS` (so per part), for one period: the only SQL form of that rule. The status is `posted`
 * for policy `realized` and `scheduled` for `scheduled`, never both. A Goal Entry counts only with its
 * opt-in; so does a Loan Entry, except a loan payment with a Category, which always counts. Nothing
 * joins `loans`.
 */
export function budgetCountWhere(
  budget: Budget,
  period: Window,
  policy: BudgetPolicy,
): SqlFragment {
  return countWhere(
    budget,
    period,
    plain('e.status = ?', [policy === 'realized' ? 'posted' : 'scheduled']),
  );
}

/**
 * The same rule over the Budget's whole span (`startDate` to `endDate`, or no end), for the Entries
 * filter: Posted and Scheduled Entries both count (owner item 8), so it is `budgetCountWhere` for
 * `realized` OR for `scheduled`. The Dates filter narrows the range on its own. It reads `entries e`
 * alone (`oncePerEntryWhere`).
 */
export function budgetSpanCountWhere(budget: Budget): SqlFragment {
  const span = budgetSpan(budget);
  return oncePerEntryWhere(
    span,
    countWhere(budget, span, plain("e.status IN ('posted', 'scheduled')")),
  );
}
