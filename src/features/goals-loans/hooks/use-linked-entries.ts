import { useAccounts, useCategories } from '@/db';
import type { Entry } from '@/domain';
import { nextPageLoader } from '@/shared/lib/next-page';
import { useMemo } from 'react';

import { linkedEntryRows } from '../model/linked-rows';

/** What the paging reads from an infinite Entries query. */
interface PagedEntriesQuery {
  readonly data: { readonly pages: readonly { readonly entries: readonly Entry[] }[] } | undefined;
  readonly isPending: boolean;
  readonly hasNextPage: boolean;
  readonly isFetching: boolean;
  readonly isRefetchError: boolean;
  readonly fetchNextPage: (options?: { cancelRefetch?: boolean }) => Promise<unknown>;
}

/** The linked Entries of an item as list rows with their names, and the paging that loads more. */
export function useLinkedEntries(entries: PagedEntriesQuery) {
  const accounts = useAccounts();
  const categories = useCategories();
  const loaded = useMemo(
    () => entries.data?.pages.flatMap((page) => page.entries) ?? [],
    [entries.data],
  );
  const rows = useMemo(
    () => linkedEntryRows(loaded, accounts.data ?? [], categories.data ?? []),
    [loaded, accounts.data, categories.data],
  );
  return {
    rows,
    listLoading: entries.isPending,
    hasMore: entries.hasNextPage,
    onMore: nextPageLoader(entries),
  };
}
