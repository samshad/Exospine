import type { Statement } from '@/db';
import { bookSeed, testBook } from '@/db/testing';
import { type BookId, type BookScope, HOME_BOOK_ID } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { CATEGORY_SEED } from './helpers/category-seed';
import { LEDGER_SEED } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';

const SHOP_BOOK = bookSeed([testBook({ id: 'shop' as BookId, name: 'Beta Shop' })]);
/** With one business Book, the top bar's business choice is every Book but Home. */
const BUSINESS: BookScope = { kind: 'all-except', bookId: HOME_BOOK_ID };
const panel = () => within(screen.getByRole('tabpanel'));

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

function open(path = '/reports/category', seed: readonly Statement[] = CATEGORY_SEED) {
  const rendered = renderApp({ path, from: '/overview', historyKey: 'k1', seed });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

describe('Category report', () => {
  it('shows three tabs with Category last, and the header, controls and tiles', async () => {
    open();
    expect(await screen.findByRole('heading', { name: 'Category Report' })).toBeInTheDocument();
    const tabs = within(await screen.findByRole('tablist', { name: 'Reports' })).getAllByRole(
      'tab',
    );
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Monthly Ledger',
      'Account Year',
      'Category',
    ]);
    expect(tabs[2]).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Benchmarks & Rolling Averages')).toBeInTheDocument();
    expect(screen.getByText('vs last 12 months')).toBeInTheDocument();
    expect(await screen.findByText('Spent in December')).toBeInTheDocument();
    expect(screen.getByText('$426.00 CAD')).toBeInTheDocument();
    expect(screen.getByText('Biggest category')).toBeInTheDocument();
    expect(screen.getAllByText('Groceries')).toHaveLength(2);
    expect(screen.getByText('Groceries · $54.00 CAD above')).toBeInTheDocument();
  });

  it('keeps the order: header, controls, tiles, share card, Benchmarks', async () => {
    open();
    await screen.findByText('Spent in December');
    const order = [
      screen.getByRole('heading', { name: 'Category Report' }),
      screen.getByRole('radiogroup', { name: 'Report kind' }),
      screen.getByText('Spent in December'),
      screen.getByRole('heading', { name: 'Where the money goes' }),
      screen.getByRole('heading', { name: 'Category Benchmarks · Current vs Rolling Average' }),
    ];
    order.slice(1).forEach((node, at) => {
      const before = order[at];
      expect(before?.compareDocumentPosition(node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    });
  });

  it('switches to Income and to a 3-month look-back', async () => {
    const { user } = open();
    await screen.findByText('Spent in December');
    await user.click(screen.getByRole('radio', { name: 'Income' }));
    expect(await screen.findByText('Earned in December')).toBeInTheDocument();
    expect(screen.getByText('Where income comes from')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: '3 mo' }));
    expect(screen.getByText('vs last 3 months')).toBeInTheDocument();
  });

  it('keeps ?month= on reload and the picks across a tab round trip', async () => {
    const { user, router } = open('/reports/category?month=2026-11');
    expect(await screen.findByText('Spent in November')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: '6 mo' }));
    await user.click(await screen.findByRole('tab', { name: 'Monthly Ledger' }));
    expect(router.state.location.pathname).toBe('/reports/monthly-ledger');
    await user.click(await screen.findByRole('tab', { name: 'Category' }));
    expect(router.state.location).toMatchObject({
      pathname: '/reports/category',
      search: '?month=2026-11',
    });
    expect(await screen.findByText('vs last 6 months')).toBeInTheDocument();
    expect(screen.getByText('Spent in November')).toBeInTheDocument();
  });

  it('steps the month and shows the empty window text', async () => {
    const { user } = open('/reports/category?month=2026-12', ONBOARDED);
    expect(await screen.findByText('No spending in this window')).toBeInTheDocument();
    expect(
      screen.getByText('No spending recorded in December or the preceding 12 months.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Income' }));
    expect(await screen.findByText('No income in this window')).toBeInTheDocument();
  });

  it('rolls the month at midnight when no month is in the address', async () => {
    vi.setSystemTime(new Date('2027-01-01T03:58:00Z'));
    open();
    expect(await screen.findByText('Spent in December')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    expect(await screen.findByText('Spent in January')).toBeInTheDocument();
  });

  it('orders the controls: month stepper and caption, kind, look-back, Book', async () => {
    open('/reports/category', [...CATEGORY_SEED, ...SHOP_BOOK]);
    await screen.findByText('Spent in December');
    const order = [
      panel().getByRole('button', { name: 'Previous month' }),
      panel().getByText('vs last 12 months'),
      panel().getByRole('radiogroup', { name: 'Report kind' }),
      panel().getByRole('radiogroup', { name: 'Look-back' }),
      panel().getByRole('radiogroup', { name: 'Book' }),
      panel().getByText('Spent in December'),
    ];
    order.slice(1).forEach((node, at) => {
      expect(order[at]?.compareDocumentPosition(node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    });
  });

  it('starts from the top bar Book and keeps a Book switch local to the report', async () => {
    act(() => {
      useBookScopeStore.setState({ scope: BUSINESS });
    });
    const { user } = open('/reports/category', [...CATEGORY_SEED, ...SHOP_BOOK]);
    expect(await screen.findByText('No spending in this window')).toBeInTheDocument();
    expect(panel().getByRole('radio', { name: 'Beta Shop' })).toBeChecked();
    await user.click(panel().getByRole('radio', { name: 'Home' }));
    expect(await screen.findByText('Spent in December')).toBeInTheDocument();
    expect(useBookScopeStore.getState().scope).toEqual(BUSINESS);
  });

  it('keeps kind, look-back, Book and chart on return to the same history entry', async () => {
    const seed = [...CATEGORY_SEED, ...SHOP_BOOK];
    const { user, unmount } = open('/reports/category', seed);
    await screen.findByText('Spent in December');
    await user.click(panel().getByRole('radio', { name: 'Home' }));
    await user.click(await screen.findByRole('radio', { name: 'Boxes' }));
    await user.click(screen.getByRole('radio', { name: '6 mo' }));
    await user.click(screen.getByRole('radio', { name: 'Income' }));
    await screen.findByText('Earned in December');
    unmount();
    open('/reports/category', seed);
    expect(await screen.findByText('Earned in December')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '6 mo' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Boxes' })).toBeChecked();
    expect(panel().getByRole('radio', { name: 'Home' })).toBeChecked();
  });

  it('keeps the ledger Book and Filters and the Category picks across Ledger → Category → Ledger', async () => {
    const { user, router } = open('/reports', [...LEDGER_SEED, ...SHOP_BOOK]);
    const heading = (count: string) =>
      screen.findByRole('heading', { name: `December 2026 Monthly Spending List (${count})` });
    await heading('7 entries');
    await user.click(panel().getByRole('radio', { name: 'Home' }));
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Groceries' }));
    await user.click(screen.getByRole('checkbox', { name: 'Cash' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    await heading('2 entries');
    await user.click(screen.getByRole('tab', { name: 'Category' }));
    await user.click(await screen.findByRole('radio', { name: '3 mo' }));
    await user.click(screen.getByRole('tab', { name: 'Monthly Ledger' }));
    await heading('2 entries');
    expect(screen.getByRole('button', { name: 'Filters (2)' })).toBeInTheDocument();
    expect(panel().getByRole('radio', { name: 'Home' })).toBeChecked();
    await user.click(screen.getByRole('tab', { name: 'Category' }));
    expect(await screen.findByRole('radio', { name: '3 mo' })).toBeChecked();
    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/overview');
  });
});
