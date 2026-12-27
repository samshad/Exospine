import type { Statement } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import type { CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { CATEGORY_SEED } from './helpers/category-seed';
import { controlledStart } from './helpers/controlled-start';
import { dec } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { HALF, huge, notices, TOO_LARGE } from './helpers/too-large-data';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  window.sessionStorage.clear();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

const spend = (id: string, date: string, cents: number, over = {}) =>
  testEntry({
    id: id as EntryId,
    title: id,
    occurredOn: date as CivilDate,
    categoryId: 'cat-groceries' as CategoryId,
    amount: cents as MinorUnits,
    ...over,
  });

function open(seed: readonly Statement[], path = '/reports/category') {
  const rendered = renderApp({ path, from: '/overview', historyKey: 'k1', seed });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

const firstRow = () => screen.getAllByRole('listitem')[0];

describe('Category report states', () => {
  it('averages over the months since the first Entry: started in October gives a 2-month average', async () => {
    open([
      ...ONBOARDED,
      ...entrySeed([
        spend('Oct', '2026-10-05', 30000),
        spend('Nov', '2026-11-05', 30000),
        spend('Dec', '2026-12-05', 33000),
      ]),
    ]);
    await screen.findByText('Spent in December');
    expect(firstRow()).toHaveTextContent('avg $300.00 CAD/mo');
    expect(firstRow()).toHaveTextContent('10% above');
  });

  it('shows "No prior average" and "new" for a first month', async () => {
    open([...ONBOARDED, ...entrySeed([spend('Dec', '2026-12-05', 33000)])]);
    await screen.findByText('Spent in December');
    expect(firstRow()).toHaveTextContent('No prior average');
    expect(firstRow()).toHaveTextContent('new');
  });

  it('never counts a Balance Correction', async () => {
    open([
      ...ONBOARDED,
      ...entrySeed([
        spend('Dec', '2026-12-05', 33000),
        dec('Fix', '2026-12-07', {
          kind: 'balance-correction',
          categoryId: null,
          direction: 'outflow',
          amount: 90000 as MinorUnits,
        }),
      ]),
    ]);
    expect(await screen.findByText('Spent in December')).toBeInTheDocument();
    expect(screen.getAllByText('$330.00 CAD').length).toBeGreaterThan(0);
    expect(screen.queryByText('$1,230.00 CAD')).toBeNull();
  });

  it('shows one notice and "Too large to show" for a month too large to add up', async () => {
    open([...ONBOARDED, ...entrySeed([huge('A'), huge('B')])]);
    await screen.findByText('Spent in December');
    expect(screen.getAllByText(TOO_LARGE).length).toBeGreaterThan(0);
    expect(notices()).toHaveLength(1);
    expect(screen.getByRole('group', { name: 'Where the money goes' })).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: /Groceries,/ })).toHaveLength(0);
  });

  it('gives a too-large average "Too large to show" and the change "–"', async () => {
    open([
      ...ONBOARDED,
      ...entrySeed([
        spend('N1', '2026-11-10', HALF),
        spend('N2', '2026-11-10', HALF),
        spend('Dec', '2026-12-05', 33000),
      ]),
    ]);
    await screen.findByText('Spent in December');
    expect(firstRow()).toHaveTextContent(`$330.00 CAD${TOO_LARGE}`);
    expect(firstRow()).toHaveTextContent('–');
    expect(notices()).toHaveLength(1);
  });

  it('says the report could not load', async () => {
    const controlled = controlledStart(CATEGORY_SEED);
    controlled.control.failReads = /FROM entries/;
    renderApp({ path: '/reports/category', start: controlled.start });
    expect(await screen.findByText('Report unavailable')).toBeInTheDocument();
    expect(
      within(screen.getByRole('alert')).getByText('The category report could not be loaded.'),
    ).toBeInTheDocument();
  });

  it('opens the Entry editor over the Category tab and Close returns', async () => {
    const { router, user } = open(CATEGORY_SEED);
    await screen.findByText('Spent in December');
    const { pathname, search } = router.state.location;
    await act(() => router.navigate('/entries/new', { state: modalState(router.state.location) }));
    const dialog = await screen.findByRole('dialog', { name: 'New entry' });
    expect(await screen.findByRole('tab', { name: 'Category', hidden: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByText('Spent in December')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /close/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect([router.state.location.pathname, router.state.location.search]).toEqual([
      pathname,
      search,
    ]);
  });

  it('narrow: tiles stack in one column and nothing scrolls sideways', async () => {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    open(CATEGORY_SEED);
    const tile = (await screen.findByText('Spent in December')).parentElement;
    expect(tile?.parentElement).toHaveClass('grid-cols-1');
    const [line, current, average] = Array.from(firstRow()?.children ?? []);
    expect(line).toHaveClass('flex-wrap');
    expect(line).toHaveTextContent('Groceries18% above');
    expect(current).toHaveClass('w-full');
    expect(average).toHaveClass('w-full');
    delete (window as { matchMedia?: unknown }).matchMedia;
  });
});
