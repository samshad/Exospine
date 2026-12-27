import type { Statement } from '@/db';
import { bookSeed, categorySeed, entrySeed, testBook, testCategory, testEntry } from '@/db/testing';
import {
  type BookId,
  type CategoryId,
  type CivilDate,
  type EntryId,
  HOME_BOOK_ID,
  type MinorUnits,
} from '@/domain';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { CATEGORY_SEED } from './helpers/category-seed';
import { renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SHOP = 'shop' as BookId;
const GROCERIES = 'cat-groceries' as CategoryId;
const entry = (id: string, cents: number, over = {}) =>
  testEntry({
    id: id.replace(' ', '-') as EntryId,
    title: id,
    occurredOn: '2026-12-09' as CivilDate,
    categoryId: GROCERIES,
    amount: cents as MinorUnits,
    ...over,
  });
const SUBS = ['Bakery', 'Dairy', 'Fruit', 'Meat', 'Snacks', 'Veg'].map((name, at) =>
  testCategory({ id: `sub-${name}` as CategoryId, name, parentId: GROCERIES, sortOrder: at }),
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

function open(seed: readonly Statement[]) {
  const rendered = renderApp({
    path: '/reports/category',
    from: '/overview',
    historyKey: 'k1',
    seed,
  });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}
const panel = () => within(screen.getByRole('tabpanel'));
const BENCHMARKS = 'Category Benchmarks · Current vs Rolling Average';
const benchmarks = () => within(screen.getByRole('region', { name: BENCHMARKS }));

describe('Category detail history and Inside list', () => {
  it('draws the Average reference, reads the chosen month, then the highlighted one', async () => {
    const { user } = open(CATEGORY_SEED);
    await screen.findByText('Spent in December');
    await user.click(benchmarks().getByRole('button', { name: 'Groceries' }));
    const history = screen.getByRole('group', { name: 'Monthly History' });
    const line = within(history).getByTestId('reference-line').querySelector('line');
    expect(line).toHaveAttribute('stroke-dasharray');
    const key = within(history.parentElement ?? history).getAllByRole('listitem');
    expect(key[0]).toHaveTextContent(/^Average \$300\.00 CAD$/);
    const readout = /^December 2026 · Current \$354\.00 CAD · Average \$300\.00 CAD$/;
    expect(screen.getByText(readout)).toBeInTheDocument();
    await user.hover(within(history).getByRole('button', { name: 'November 2026, $300.00 CAD' }));
    expect(
      screen.getByText(/^November 2026 · Current \$300\.00 CAD · Average/),
    ).toBeInTheDocument();
  });

  it('shows the first 5 parts, then "<N> more" shows the rest', async () => {
    const subs = SUBS.map((sub, at) =>
      entry(`s-${sub.name}`, 1000 * (at + 1), { subcategoryId: sub.id }),
    );
    const { user } = open([...CATEGORY_SEED, ...categorySeed(SUBS), ...entrySeed(subs)]);
    await screen.findByText('Spent in December');
    await user.click(benchmarks().getByRole('button', { name: 'Groceries' }));
    const inside = () =>
      within(screen.getByText('Inside Groceries').parentElement ?? document.body);
    expect(inside().getAllByRole('listitem')).toHaveLength(5);
    await user.click(inside().getByRole('button', { name: '2 more' }));
    expect(inside().getAllByRole('listitem')).toHaveLength(7);
    expect(inside().queryByRole('button', { name: /more$/ })).toBeNull();
  });
});

describe('Inspect entries (D7)', () => {
  const seed = [
    ...CATEGORY_SEED,
    ...bookSeed([testBook({ id: SHOP, name: 'Beta Shop' })]),
    ...entrySeed([entry('Shop groceries', 20000, { bookId: SHOP })]),
  ];

  it.each([
    ['Open ↗', () => screen.getByRole('link', { name: 'Inspect Groceries entries' })],
    ['View Entries', () => screen.getByRole('link', { name: 'View Entries' })],
  ])('%s sets the top bar to the report Book and lists the same Entries', async (_, link) => {
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: HOME_BOOK_ID } });
    });
    const { user, router } = open(seed);
    await screen.findByText('Spent in December');
    await user.click(panel().getByRole('radio', { name: 'Beta Shop' }));
    await screen.findByRole('region', { name: BENCHMARKS });
    await user.click(benchmarks().getByRole('button', { name: 'Groceries' }));
    expect(
      await screen.findByText(/^\$200\.00 CAD in Dec · 100% of spending$/),
    ).toBeInTheDocument();
    await user.click(link());
    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries');
    });
    // With one business Book, the report's "Beta Shop" is every Book but Home.
    expect(useBookScopeStore.getState().scope).toEqual({
      kind: 'all-except',
      bookId: HOME_BOOK_ID,
    });
    expect(await screen.findByRole('radio', { name: 'Beta Shop' })).toBeChecked();
    expect(await screen.findByRole('button', { name: /Shop groceries/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Groceries-dec/ })).toBeNull();
  });
});
