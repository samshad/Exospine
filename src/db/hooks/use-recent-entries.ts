import type { BookScope, CivilDate, ListRow } from '@/domain';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { listRecentEntries } from '../repositories/recent-entries-query';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

const RECENT_LIMIT = 8;

/** The latest 8 list items on or after `from`, newest first; refreshed with every Entry write. */
export function useRecentEntries(from: CivilDate, scope: BookScope): UseQueryResult<ListRow[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.entriesRecent(from, scope),
    queryFn: () => listRecentEntries(client, from, scope, RECENT_LIMIT),
  });
}
