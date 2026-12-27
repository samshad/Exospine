import type { BookScope, DateRange, DayTotalsGroup } from '@/domain';
import { skipToken, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { dayTotalGroups } from '../repositories/day-totals-query';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

/** Posted sums per day and currency over a date range in the Book scope; reads nothing until `enabled`. */
export function useDayTotals(
  range: DateRange,
  scope: BookScope,
  enabled: boolean,
): UseQueryResult<DayTotalsGroup[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.entriesDayTotals(range, scope),
    queryFn: enabled ? () => dayTotalGroups(client, range, scope) : skipToken,
  });
}
