import { describe, expect, it, vi } from 'vitest';

import { nextPageLoader } from '../next-page';

const query = (
  more: { hasNextPage?: boolean; isFetching?: boolean; isRefetchError?: boolean } = {},
) => ({
  hasNextPage: true,
  isFetching: false,
  isRefetchError: false,
  fetchNextPage: vi.fn(() => Promise.resolve()),
  ...more,
});

describe('nextPageLoader', () => {
  it('asks for the next page, and never cancels a read that began since it was drawn', () => {
    const list = query();
    nextPageLoader(list)();
    expect(list.fetchNextPage).toHaveBeenCalledExactlyOnceWith({ cancelRefetch: false });
  });

  it.each([
    ['there is no next page', { hasNextPage: false }],
    ['a refresh runs or a next page is on its way', { isFetching: true }],
    ['a failed refresh waits for its Retry', { isRefetchError: true }],
  ])('asks for nothing while %s', (_name, state) => {
    const list = query(state);
    nextPageLoader(list)();
    expect(list.fetchNextPage).not.toHaveBeenCalled();
  });
});
