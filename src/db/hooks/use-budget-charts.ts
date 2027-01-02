import type { BreakdownSlice, Budget, BudgetPeriod, CategoryTotal, DayTotal } from '@/domain';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { budgetCategoryTotals, budgetDayTotals } from '../repositories/budget-chart-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

type Window = Pick<BudgetPeriod, 'from' | 'to'>;

/** One day-totals read: a window, and the Category slice to count (`null` is the whole Budget). */
export interface DayTotalsRequest {
  readonly window: Window;
  readonly slice: BreakdownSlice | null;
}

/**
 * The counted total of each Category of a Budget in a period. Off while either is null; an off read
 * stays pending without data, so a screen that waits leaves it out of its `loadState`.
 */
export function useBudgetCategoryTotals(
  budget: Budget | null,
  period: Window | null,
): UseQueryResult<CategoryTotal[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.budgetCategoryTotals(budget, period),
    queryFn: () =>
      budget === null || period === null ? [] : budgetCategoryTotals(client, budget, period),
    enabled: budget !== null && period !== null,
  });
}

/** The counted total of each day for each request: one `useQueries` call, results in request order. */
export function useBudgetDayTotals(
  budget: Budget,
  requests: readonly DayTotalsRequest[],
): UseQueryResult<DayTotal[]>[] {
  const { client } = useDatabase();
  return useQueries({
    queries: requests.map(({ window, slice }) => ({
      queryKey: queryKeys.budgetDayTotals(budget, window, slice),
      queryFn: () => budgetDayTotals(client, budget, window, slice),
    })),
  });
}
