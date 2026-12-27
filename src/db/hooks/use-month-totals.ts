import type { BookScope, DateRange, TotalsGroup } from '@/domain';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { monthTotalGroups } from '../repositories/month-totals-query';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

/** Posted sums per currency over a date range in the Book scope; refreshed with every Entry write. */
export function useMonthTotals(range: DateRange, scope: BookScope): UseQueryResult<TotalsGroup[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.entriesMonthTotals(range, scope),
    queryFn: () => monthTotalGroups(client, range, scope),
  });
}
