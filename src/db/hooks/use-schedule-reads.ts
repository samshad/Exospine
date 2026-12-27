import type { BookScope, DateRange, Entry } from '@/domain';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import {
  listMonthRows,
  listWaitingEntries,
  type WaitingQuery,
} from '../repositories/schedule-queries';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

/** Waiting Entries, both halves of every Transfer; refreshed with every Entry write. */
export function useWaitingEntries(query: WaitingQuery): UseQueryResult<Entry[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.scheduleWaiting(query),
    queryFn: () => listWaitingEntries(client, query),
  });
}

/** A month's Posted and Skipped rows in the Book scope. */
export function useMonthRows(range: DateRange, scope: BookScope): UseQueryResult<Entry[]> {
  const { client } = useDatabase();
  const queryKey = queryKeys.scheduleMonth(range, scope);
  return useQuery({ queryKey, queryFn: () => listMonthRows(client, range, scope) });
}
