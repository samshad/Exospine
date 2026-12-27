import type { Category } from '@/domain';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { listCategories } from '../repositories/categories-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

// jscpd:ignore-start -- L4 thin query wrapper
export function useCategories(): UseQueryResult<Category[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.categories,
    queryFn: () => listCategories(client),
  });
}
// jscpd:ignore-end
