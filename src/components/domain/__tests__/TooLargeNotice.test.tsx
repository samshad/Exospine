import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import {
  ALL_BOOKS_SCOPE,
  type BookScope,
  EMPTY_FILTER,
  HOME_BOOK_ID,
  filterToSearch,
  type EntryFilter,
} from '@/domain';

import { TooLargeNotice } from '../TooLargeNotice';
import { TopBarScopeContext } from '../top-bar-scope';

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

function setup(filter?: EntryFilter) {
  render(
    <MemoryRouter>
      {filter ? (
        <TooLargeNotice scope={ALL_BOOKS_SCOPE} filter={filter} />
      ) : (
        <TooLargeNotice scope={ALL_BOOKS_SCOPE} />
      )}
      <Where />
    </MemoryRouter>,
  );
  return screen.getByRole('link', { name: 'Show largest amounts' });
}

describe('TooLargeNotice', () => {
  it('shows the notice and links to Entries sorted by Largest amount, keeping a given filter', () => {
    expect(setup().getAttribute('href')).toBe(
      `/entries?${filterToSearch({ ...EMPTY_FILTER, sort: 'largest' })}`,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'A total is too large to show. An amount may have been typed by mistake.',
    );
  });

  it('keeps the given filter in the link and forces the sort', () => {
    const filter: EntryFilter = {
      ...EMPTY_FILTER,
      side: 'income',
      directions: ['outflow'],
      sort: 'oldest',
    };
    const href = setup(filter).getAttribute('href');
    expect(href).toBe(`/entries?${filterToSearch({ ...filter, sort: 'largest' })}`);
    expect(href).toContain('side=income');
  });

  it('sets the top bar to its scope on a press, and not before', async () => {
    const scope: BookScope = { kind: 'one', bookId: HOME_BOOK_ID };
    const setScope = vi.fn();
    render(
      <MemoryRouter>
        <TopBarScopeContext value={setScope}>
          <TooLargeNotice scope={scope} />
        </TopBarScopeContext>
        <Where />
      </MemoryRouter>,
    );
    expect(setScope).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('link', { name: 'Show largest amounts' }));
    expect(setScope).toHaveBeenCalledExactlyOnceWith(scope);
    expect(screen.getByTestId('where')).toHaveTextContent('/entries?');
  });
});
