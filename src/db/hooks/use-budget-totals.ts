import {
  type Budget,
  type BudgetPeriod,
  type BudgetTotals,
  type CivilDate,
  currentPeriodIndex,
  periodAt,
} from '@/domain';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { budgetTotals } from '../repositories/budget-totals-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

/** The realized and scheduled totals of a Budget in a period. */
export function useBudgetTotals(
  budget: Budget,
  period: BudgetPeriod,
): UseQueryResult<BudgetTotals> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.budgetTotals(budget, period),
    queryFn: () => budgetTotals(client, budget, period),
  });
}

/**
 * The totals of each Budget in its current period, for lists: one `useQueries` call, results in the
 * order of `budgets`. A Budget with no period to show stays off.
 */
export function useBudgetTotalsList(
  budgets: readonly Budget[],
  today: CivilDate,
): UseQueryResult<BudgetTotals>[] {
  const { client } = useDatabase();
  return useQueries({
    queries: budgets.map((budget) => {
      const period = periodAt(budget, currentPeriodIndex(budget, today));
      return {
        queryKey: queryKeys.budgetTotals(budget, period ?? { from: today, to: today }),
        enabled: period !== null,
        queryFn: () =>
          period === null
            ? Promise.reject(new Error('no-period'))
            : budgetTotals(client, budget, period),
      };
    }),
  });
}
