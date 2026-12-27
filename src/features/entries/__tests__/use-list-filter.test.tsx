import { act, render, screen, waitFor } from '@testing-library/react';
import { useLayoutEffect, useRef } from 'react';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { type ListAddress, useListFilter } from '../hooks/use-list-filter';

/** Shows the filter; with `types` it types those words at the first paint, before the page has its own key. */
function Page({ types, address }: { types?: string; address?: ListAddress }) {
  const { filter, setFilter } = useListFilter(address);
  const typed = useRef(false);
  useLayoutEffect(() => {
    if (types === undefined || typed.current) return;
    typed.current = true;
    setFilter({ ...filter, search: types });
  });
  return (
    <>
      <output aria-label="Words">{filter.search}</output>
      <output aria-label="Accounts">{filter.accountIds.join(' ')}</output>
    </>
  );
}

const words = () => screen.getByRole('status', { name: 'Words' });
const accounts = () => screen.getByRole('status', { name: 'Accounts' });
const saved = (key: string) => window.sessionStorage.getItem(`entries-filter:${key}`);
const save = (key: string, search: string) => {
  window.sessionStorage.setItem(
    `entries-filter:${key}`,
    JSON.stringify({ search, minAmount: '', maxAmount: '' }),
  );
};

/** A browser router starts a fresh load at the key "default"; the memory router needs it given. */
function freshLoad(page: React.JSX.Element, search = '') {
  const router = createMemoryRouter(
    [
      { path: '/entries', element: page },
      { path: '/other', element: <p>Other page</p> },
    ],
    { initialEntries: [{ pathname: '/entries', search, key: 'default' }] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

type Router = ReturnType<typeof freshLoad>;

async function ownKey(router: Router) {
  await waitFor(() => {
    expect(router.state.location.key).not.toBe('default');
  });
  return router.state.location.key;
}

beforeEach(() => {
  window.sessionStorage.clear();
});

describe('useListFilter', () => {
  it('keeps letters typed before a fresh load has its own key', async () => {
    const router = freshLoad(<Page types="co" />);
    const key = await ownKey(router);
    await waitFor(() => {
      expect(saved(key)).toContain('"co"');
    });
    expect(words()).toHaveTextContent('co');
    expect(saved('default')).toBeNull();
  });

  it('keeps those letters beside the filter of the link', async () => {
    const router = freshLoad(<Page types="co" />, '?account=chq');
    const key = await ownKey(router);
    await waitFor(() => {
      expect(saved(key)).toContain('"co"');
    });
    expect(words()).toHaveTextContent('co');
    expect(accounts()).toHaveTextContent('chq');
  });

  it('shows the filter of a link and no old words', async () => {
    save('default', 'old words');
    save('earlier', 'old words');
    const router = freshLoad(<Page />, '?account=chq');
    await ownKey(router);
    expect(accounts()).toHaveTextContent('chq');
    expect(words()).toBeEmptyDOMElement();
  });

  it('brings the letters back after another page, and opens clean from a new link', async () => {
    const router = freshLoad(<Page types="co" />);
    const key = await ownKey(router);
    await waitFor(() => {
      expect(saved(key)).toContain('"co"');
    });
    await act(() => router.navigate('/other'));
    expect(screen.getByText('Other page')).toBeVisible();
    await act(() => router.navigate(-1));
    expect(words()).toHaveTextContent('co');
    // The same mounted page under a new history entry, as a tap on the Entries tab.
    await act(() => router.navigate('/entries'));
    expect(words()).toBeEmptyDOMElement();
    await act(() => router.navigate(-1));
    expect(words()).toHaveTextContent('co');
  });

  it('only reads behind a dialog: it types nothing and shows what its own key saved', () => {
    save('a', 'kept');
    const behind = (key: string | null) => (
      <MemoryRouter>
        <Page types="typed" address={{ search: '?account=chq', key }} />
      </MemoryRouter>
    );
    const { rerender } = render(behind(null));
    expect(words()).toBeEmptyDOMElement();
    rerender(behind('a'));
    expect(words()).toHaveTextContent('kept');
    expect(accounts()).toHaveTextContent('chq');
    expect(saved('a')).toContain('"kept"');
  });
});
