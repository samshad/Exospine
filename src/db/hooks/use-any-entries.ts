import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { hasAnyEntries } from '../repositories/any-entries-query';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

/** Whether the Ledger holds any Entry at all; refreshed with every Entry write. */
export function useHasAnyEntries(): UseQueryResult<boolean> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.entriesAny,
    queryFn: () => hasAnyEntries(client),
  });
}
