import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { createMemoryRouter, useLocation } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, it } from 'vitest';

import { useBackClearsSearch } from '../use-back-clears-search';

function Page() {
  const [search, setSearch] = useState('');
  const location = useLocation();
  useBackClearsSearch(search, () => {
    setSearch('');
  });
  return (
    <div>
      <input
        aria-label="Search"
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
        }}
      />
      <p>at {location.pathname}</p>
    </div>
  );
}

function open(from?: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>start</p> },
      { path: '/page', element: <Page /> },
    ],
    from === undefined
      ? { initialEntries: ['/page'] }
      : { initialEntries: [from, '/page'], initialIndex: 1 },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const type = (text: string) => {
  act(() => {
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: text } });
  });
};

const back = (router: ReturnType<typeof open>) =>
  act(async () => {
    await router.navigate(-1);
  });

describe('useBackClearsSearch (story 8)', () => {
  it('clears a non-empty search on Back before leaving the page', async () => {
    const router = open('/');
    type('rent');
    expect(screen.getByLabelText('Search')).toHaveValue('rent');
    await back(router);
    expect(screen.getByLabelText('Search')).toHaveValue('');
    expect(router.state.location.pathname).toBe('/page');
  });

  it('leaves the page on the next Back', async () => {
    const router = open('/');
    type('rent');
    await back(router);
    await back(router);
    expect(router.state.location.pathname).toBe('/');
  });

  it('pushes only one entry however much is typed', async () => {
    const router = open('/');
    type('r');
    type('re');
    type('ren');
    await back(router);
    expect(screen.getByLabelText('Search')).toHaveValue('');
    await back(router);
    expect(router.state.location.pathname).toBe('/');
  });

  it('leaves the page on the first Back after the search is emptied by hand', async () => {
    const router = open('/');
    type('rent');
    await act(async () => {
      await Promise.resolve();
    });
    type('');
    await act(async () => {
      await Promise.resolve();
    });
    expect(router.state.location.pathname).toBe('/page');
    await back(router);
    expect(router.state.location.pathname).toBe('/');
  });

  it('pushes again when typing restarts after a hand clear', async () => {
    const router = open('/');
    type('rent');
    type('');
    type('gas');
    await act(async () => {
      await Promise.resolve();
    });
    await back(router);
    expect(screen.getByLabelText('Search')).toHaveValue('');
    expect(router.state.location.pathname).toBe('/page');
    await back(router);
    expect(router.state.location.pathname).toBe('/');
  });

  it('does nothing extra while the search is empty', async () => {
    const router = open('/');
    await back(router);
    expect(router.state.location.pathname).toBe('/');
  });
});
