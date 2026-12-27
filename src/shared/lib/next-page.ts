import { useEffect, useRef } from 'react';

interface ReadOptions {
  readonly cancelRefetch?: boolean;
}

interface PagedQuery {
  readonly hasNextPage: boolean;
  readonly isFetching: boolean;
  readonly isRefetchError: boolean;
  readonly fetchNextPage: (options?: ReadOptions) => Promise<unknown>;
}

interface PagedRead {
  readonly data: { readonly pages: readonly unknown[] } | undefined;
  readonly hasNextPage: boolean;
}

interface PagedButtonQuery extends PagedRead {
  readonly fetchNextPage: (
    options?: ReadOptions,
  ) => Promise<PagedRead & { readonly isError: boolean }>;
}

/** Joins a read that is running. The query library would cancel it, such as the refresh after a write. */
const JOIN: ReadOptions = { cancelRefetch: false };

/**
 * For the end of a list: asks for the next page, but not during another read of the list, nor after
 * a refresh that failed: a page that loads would hide the failure. Call it while drawing, so that
 * the end of a read draws again and an end still in view asks again.
 */
export function nextPageLoader(query: PagedQuery): () => void {
  const { hasNextPage, isFetching, isRefetchError, fetchNextPage } = query;
  return () => {
    if (hasNextPage && !isFetching && !isRefetchError) void fetchNextPage(JOIN);
  };
}

const pageCount = ({ data }: PagedRead) => data?.pages.length ?? 0;

/**
 * For a "Load more" button, where no press may be ignored: a press during a refresh waits for it and
 * then loads one page. After a refresh that failed it loads none: that would hide the failure.
 * `list` tells which list is shown: once another one is, or the screen is left, it loads none.
 */
export function useNextPageButton(query: PagedButtonQuery, list: unknown): () => void {
  const shown = useRef<unknown>(null);
  useEffect(() => {
    shown.current = list;
    return () => {
      shown.current = null;
    };
  }, [list]);
  const load = async () => {
    const read = await query.fetchNextPage(JOIN);
    // No page more: the press joined a refresh, also one that began since the button was drawn.
    const joined = pageCount(read) <= pageCount(query);
    if (joined && shown.current === list && !read.isError && read.hasNextPage)
      await query.fetchNextPage(JOIN);
  };
  return () => {
    if (query.hasNextPage) void load();
  };
}
