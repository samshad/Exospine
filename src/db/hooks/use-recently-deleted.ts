import { DEFAULT_RETENTION_DAYS, type RecentlyDeletedItem, utcMillis } from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { listRecentlyDeleted } from '../repositories/recently-deleted-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

/** The bin, newest first, without items older than `days` (the Keep for setting, default 30). */
export function useRecentlyDeleted(
  days: number = DEFAULT_RETENTION_DAYS,
): UseQueryResult<RecentlyDeletedItem[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.recentlyDeletedList(days),
    queryFn: () => listRecentlyDeleted(client, utcMillis(deviceNow()), days),
  });
}
