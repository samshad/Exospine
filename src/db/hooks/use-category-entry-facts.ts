import type { CategoryId, KindSwitchEntry } from '@/domain';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { listCategoryEntryFacts } from '../repositories/categories-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

/** The Entry facts the Kind switch dialog counts; waits until a Category is chosen. */
export function useCategoryEntryFacts(id: CategoryId | null): UseQueryResult<KindSwitchEntry[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.categoryEntryFacts(id),
    queryFn: () => (id === null ? [] : listCategoryEntryFacts(client, id)),
    enabled: id !== null,
  });
}
