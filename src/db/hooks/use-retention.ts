import type { RetentionDays } from '@/domain';
import { useQuery, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { planApplyRetention, planPurgeExpired } from '../repositories/recently-deleted-restore';
import { getRecentlyDeletedRetention } from '../repositories/settings-repository';
import { saveKeys } from '../save/save-keys';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';
import { useReadThenWrite } from './read-then-write';

/** "Keep for" days of Recently Deleted (7, 15 or 30; default 30). */
export function useRetention(): UseQueryResult<RetentionDays> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.retention,
    queryFn: () => getRecentlyDeletedRetention(client),
  });
}

/** Saves the value and drops (with markers) what a shorter one removes; resolves to the count. */
export function useApplyRetention(): UseMutationResult<number, DbError, RetentionDays> {
  return useReadThenWrite(
    async (client, days, now) => {
      const { statements, removed } = await planApplyRetention(client, days, now);
      return { key: saveKeys.recentlyDeletedRetention, statements, result: removed };
    },
    [queryKeys.retention, queryKeys.recentlyDeleted],
  );
}

/** On page open: removes expired items on this Device, writing no markers; resolves to the count. */
export function usePurgeExpired(): UseMutationResult<number, DbError, void> {
  return useReadThenWrite(
    async (client, _input, now) => {
      const { statements, purged } = await planPurgeExpired(client, now);
      return { key: saveKeys.recentlyDeletedPurge, statements, result: purged };
    },
    [queryKeys.recentlyDeleted],
  );
}
