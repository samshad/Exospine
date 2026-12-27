import type { BreakdownSlice, Budget, BudgetPeriod } from '@/domain';
import {
  type InfiniteData,
  useInfiniteQuery,
  type UseInfiniteQueryResult,
} from '@tanstack/react-query';

import { listCountedPage } from '../repositories/budget-totals-repository';
import type { SortCursor } from '../repositories/entry-sort-sql';
import type { FilteredPage } from '../repositories/filtered-entries';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

/** The Posted Entries a Budget counts in a period, newest first, 200 at a time; with a `slice`, one Category's. */
export function useCountedEntries(
  budget: Budget,
  period: BudgetPeriod,
  slice: BreakdownSlice | null = null,
): UseInfiniteQueryResult<InfiniteData<FilteredPage, SortCursor | null>> {
  const { client } = useDatabase();
  return useInfiniteQuery({
    queryKey: queryKeys.budgetCounted(budget, period, slice),
    queryFn: ({ pageParam }) => listCountedPage(client, budget, period, pageParam, slice),
    initialPageParam: null as SortCursor | null,
    getNextPageParam: (page) => page.next ?? undefined,
  });
}
