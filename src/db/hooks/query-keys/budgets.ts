import type { BreakdownSlice, Budget, BudgetId, BudgetPeriod } from '@/domain';

/** Both sit under `['entries', …]`, so every Entry write refreshes them (and every Budget write does). */
export const BUDGET_TOTALS_PREFIX = ['entries', 'budget-totals'] as const;
export const BUDGET_COUNTED_PREFIX = ['entries', 'budget-counted'] as const;
export const BUDGET_CHART_PREFIX = ['entries', 'budget-chart'] as const;

/** The Budget fields the totals and counted reads use (`budgetCountWhere`); a rename or recolour is not one. */
function countRule(b: Budget) {
  return [
    b.id,
    b.kind,
    b.side,
    b.currency,
    b.bookId,
    b.accountIds,
    b.includedCategoryIds,
    b.excludedCategoryIds,
    b.countBalanceCorrections,
    b.countLoanEntries,
    b.countGoalDeposits,
  ] as const;
}

export const budgetKeys = {
  budgets: ['budgets'] as const,
  budgetLimits: ['budgets', 'limits'] as const,
  budget: (id: BudgetId) => ['budgets', id] as const,
  budgetTotalsAll: BUDGET_TOTALS_PREFIX,
  budgetCountedAll: BUDGET_COUNTED_PREFIX,
  budgetTotals: (budget: Budget, period: Pick<BudgetPeriod, 'from' | 'to'>) =>
    [...BUDGET_TOTALS_PREFIX, countRule(budget), period.from, period.to] as const,
  budgetChartAll: BUDGET_CHART_PREFIX,
  budgetCounted: (
    budget: Budget,
    period: Pick<BudgetPeriod, 'from' | 'to'>,
    slice: BreakdownSlice | null = null,
  ) => [...BUDGET_COUNTED_PREFIX, countRule(budget), period.from, period.to, slice] as const,
  budgetCategoryTotals: (
    budget: Budget | null,
    period: Pick<BudgetPeriod, 'from' | 'to'> | null,
  ) =>
    budget === null || period === null
      ? ([...BUDGET_CHART_PREFIX, 'categories', null] as const)
      : ([
          ...BUDGET_CHART_PREFIX,
          'categories',
          countRule(budget),
          period.from,
          period.to,
        ] as const),
  budgetDayTotals: (
    budget: Budget,
    window: Pick<BudgetPeriod, 'from' | 'to'>,
    slice: BreakdownSlice | null,
  ) => [...BUDGET_CHART_PREFIX, 'days', countRule(budget), window.from, window.to, slice] as const,
};
