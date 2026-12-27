import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import type { Book } from '@/domain';

import { listBooks } from '../repositories/books-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

// jscpd:ignore-start -- L4 thin query wrapper
export function useBooks(): UseQueryResult<Book[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.books,
    queryFn: () => listBooks(client),
  });
}
// jscpd:ignore-end
