import { QueryClient, QueryClientProvider, useInfiniteQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { type ReactNode, useEffect } from 'react';
import { describe, expect, it } from 'vitest';

import { nextPageLoader } from '../next-page';

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

/** A list of three pages on the real query library; `refresh` holds every read until it is let go. */
async function openList() {
  const source = { title: 'Old', wait: Promise.resolve(), inView: false };
  const reads: string[] = [];
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(
    () => {
      const query = useInfiniteQuery({
        queryKey: ['entries'],
        queryFn: async ({ pageParam }) => {
          const title = `${source.title} ${String(pageParam)}`;
          reads.push(title);
          await source.wait;
          return title;
        },
        initialPageParam: 0,
        getNextPageParam: (_page, _all, last) => (last < 2 ? last + 1 : undefined),
      });
      const list = { rows: query.data?.pages, onMore: nextPageLoader(query) };
      // As the end of a list does: while it is in view, every draw asks.
      useEffect(() => {
        if (source.inView) list.onMore();
      });
      return list;
    },
    { wrapper },
  );
  const text = () => JSON.stringify(result.current.rows);
  await waitFor(() => {
    expect(text()).toContain('Old 0');
  });
  const refresh = () => {
    let release: () => void = () => undefined;
    source.title = 'New';
    source.wait = new Promise((resolve) => {
      release = resolve;
    });
    act(() => {
      void client.invalidateQueries({ queryKey: ['entries'] });
    });
    return () => {
      release();
    };
  };
  const more = () => {
    result.current.onMore();
  };
  return { source, reads, text, refresh, more };
}

describe('the end of a list reached during a refresh', () => {
  it.each([
    ['before the refresh is drawn', false],
    ['once the refresh is drawn', true],
  ])('keeps the refresh, %s', async (_name, drawn) => {
    const list = await openList();
    const release = list.refresh();
    if (drawn) await settle();
    act(list.more);
    release();
    await settle();
    expect(list.text()).toContain('New 0');
    expect(list.text()).not.toContain('Old');
  });

  it('asks again after the refresh while the end is still in view', async () => {
    const list = await openList();
    const release = list.refresh();
    await settle();
    list.source.inView = true;
    act(list.more);
    expect(list.reads).toEqual(['Old 0', 'New 0']);
    release();
    await settle();
    expect(list.reads).toEqual(['Old 0', 'New 0', 'New 1', 'New 2']);
    expect(list.text()).toContain('New 2');
  });

  it('reads a next page once when the end is reached twice', async () => {
    const list = await openList();
    act(() => {
      list.more();
      list.more();
    });
    await settle();
    expect(list.reads).toEqual(['Old 0', 'Old 1']);
  });
});
