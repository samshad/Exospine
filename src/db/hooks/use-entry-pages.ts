import {
  type InfiniteData,
  type QueryKey,
  useInfiniteQuery,
  type UseInfiniteQueryResult,
} from '@tanstack/react-query';

import type { SortCursor } from '../repositories/entry-sort-sql';
import type { FilteredPage } from '../repositories/filtered-entries';

/** The one paged read of the Entries a Goal or a Loan page lists: newest first, a page at a time. */
export function useEntryPages(
  queryKey: QueryKey,
  load: (cursor: SortCursor | null) => Promise<FilteredPage>,
): UseInfiniteQueryResult<InfiniteData<FilteredPage, SortCursor | null>> {
  return useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => load(pageParam),
    initialPageParam: null as SortCursor | null,
    getNextPageParam: (page) => page.next ?? undefined,
  });
}
