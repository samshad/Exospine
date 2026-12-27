import { QueryClient, QueryClientProvider, useInfiniteQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { useNextPageButton } from '../next-page';

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

/** Lists A and B of three pages each on the real query library, both read once; A is shown. */
async function openLists() {
  const reads: string[] = [];
  let held: Promise<void> = Promise.resolve();
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const view = renderHook(
    ({ list }: { list: string }) => {
      const query = useInfiniteQuery({
        queryKey: ['entries', list],
        queryFn: async ({ pageParam }) => {
          const page = `${list}${String(pageParam)}`;
          reads.push(page);
          await held;
          return page;
        },
        initialPageParam: 0,
        getNextPageParam: (_page, _all, last) => (last < 2 ? last + 1 : undefined),
      });
      return { pages: query.data?.pages, press: useNextPageButton(query, list) };
    },
    { wrapper, initialProps: { list: 'B' } },
  );
  const pagesOf = (list: string) =>
    client.getQueryData<{ pages: string[] }>(['entries', list])?.pages;
  await waitFor(() => {
    expect(pagesOf('B')).toEqual(['B0']);
  });
  view.rerender({ list: 'A' });
  await waitFor(() => {
    expect(view.result.current.pages).toEqual(['A0']);
  });
  /** Starts a refresh of A that waits, and gives what lets it go. */
  const refresh = () => {
    let release: () => void = () => undefined;
    held = new Promise((resolve) => {
      release = resolve;
    });
    act(() => {
      void client.invalidateQueries({ queryKey: ['entries', 'A'] });
    });
    return async () => {
      release();
      await settle();
    };
  };
  const press = () => {
    act(() => {
      view.result.current.press();
    });
  };
  return { ...view, pagesOf, reads, refresh, press };
}

describe('a press on "Load more"', () => {
  it('loads one page when nothing else is read', async () => {
    const { press, pagesOf } = await openLists();
    press();
    await settle();
    expect(pagesOf('A')).toEqual(['A0', 'A1']);
  });

  it.each([
    ['before the refresh is drawn', false, 1],
    ['twice before the refresh is drawn', false, 2],
    ['twice once the refresh is drawn', true, 2],
  ])('loads exactly one page after the refresh, %s', async (_name, drawn, presses) => {
    const { press, pagesOf, refresh, reads } = await openLists();
    const release = refresh();
    if (drawn) await settle();
    for (let i = 0; i < presses; i += 1) press();
    await release();
    expect(pagesOf('A')).toEqual(['A0', 'A1']);
    expect(reads).toEqual(['B0', 'A0', 'A0', 'A1']);
  });

  it('loads no page of another list that is shown while it waits', async () => {
    const { press, pagesOf, refresh, rerender } = await openLists();
    const release = refresh();
    await settle();
    press();
    rerender({ list: 'B' });
    await release();
    expect(pagesOf('A')).toEqual(['A0']);
    expect(pagesOf('B')).toEqual(['B0']);
  });

  it('loads no page once the screen is left', async () => {
    const { press, pagesOf, refresh, unmount } = await openLists();
    const release = refresh();
    await settle();
    press();
    unmount();
    await release();
    expect(pagesOf('A')).toEqual(['A0']);
  });
});
