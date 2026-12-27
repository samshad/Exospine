import {
  accountStatement,
  bookSeed,
  entrySeed,
  testAccount,
  testBook,
  testEntry,
  testTransfer,
} from '@/db/testing';
import {
  type AccountId,
  BALANCE_CORRECTION_TITLE,
  type BookId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  type MinorUnits,
} from '@/domain';
import { moneyText } from '@/test/money-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { YEAR_SEED } from './helpers/account-year-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';

const SAVINGS = 'acc-sav' as AccountId;

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

function stubWide(wide: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: wide,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  stubWide(true);
});
afterEach(() => {
  vi.useRealTimers();
  delete (window as { matchMedia?: unknown }).matchMedia;
  window.sessionStorage.clear();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

function open(path: string, historyKey = 'k1') {
  const rendered = renderApp({ path, historyKey, seed: YEAR_SEED });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

const table = () => screen.findByRole('table');

function rowAt(rows: HTMLElement[], at: number) {
  const row = rows[at];
  if (row === undefined) throw new Error('The row is missing');
  return within(row);
}

describe('Account Year tab', () => {
  it('opens as the second tab on the Primary Account and lists every month of the year', async () => {
    const { router } = open('/reports/account-year');
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Monthly Ledger',
      'Account Year',
      'Category',
    ]);
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(router.state.location.pathname).toBe('/reports/account-year');
    const rows = within(await table()).getAllByRole('row');
    // Header row, then January to December (today is 12 Dec).
    expect(rows).toHaveLength(13);
    const march = rowAt(rows, 3);
    expect(march.getByRole('link', { name: 'March' })).toHaveAttribute(
      'href',
      `/reports/ledger/${DEFAULT_ACCOUNT_ID}?month=2026-03`,
    );
    expect(march.getByText('$700.00 CAD')).toBeInTheDocument();
    expect(march.getByText(moneyText('−$300.00 CAD'))).toBeInTheDocument();
  });

  it('tags the highest and lowest month and notes months with no activity', async () => {
    open(`/reports/account-year?account=${DEFAULT_ACCOUNT_ID}&year=2026`);
    const rows = within(await table()).getAllByRole('row');
    const january = rowAt(rows, 1);
    expect(january.getByText('▼ Lowest')).toBeInTheDocument();
    expect(january.getByText('no activity recorded')).toBeInTheDocument();
    const february = rowAt(rows, 2);
    expect(february.getByText('▲ Highest')).toBeInTheDocument();
    expect(february.getByText('first activity in February')).toBeInTheDocument();
  });

  it('shows the stats and the high and low lines', async () => {
    open('/reports/account-year?year=2026');
    expect(await screen.findByText('Opened 2026 at $0.00 CAD')).toBeInTheDocument();
    expect(screen.getByText(moneyText('YTD change +$550.00 CAD'))).toBeInTheDocument();
    expect(screen.getByText('▲ High: February ($1,000.00 CAD)')).toBeInTheDocument();
    expect(screen.getByText('▼ Low: January ($0.00 CAD)')).toBeInTheDocument();
    expect(screen.getByText('Year Low')).toBeInTheDocument();
    expect(screen.getByText('Year High')).toBeInTheDocument();
    expect(screen.getAllByText('2026 Monthly Balance Curve — Cash · End of December')).toHaveLength(
      2,
    );
  });

  it('describes the chart by the stats and switches to the trajectory view', async () => {
    const { user } = open('/reports/account-year?year=2026');
    const chart = await screen.findByRole('group', { name: 'Balance curve' });
    const figure = chart.closest('figure');
    const statsId = figure?.getAttribute('aria-describedby') ?? '';
    expect(statsId).not.toBe('');
    expect(document.getElementById(statsId)).toHaveTextContent('Year High');
    await user.click(screen.getByRole('radio', { name: '12-Month Balance Trajectory' }));
    expect(await screen.findByRole('group', { name: '12-Month Balance Trajectory' })).toBeVisible();
    expect(screen.queryByRole('group', { name: 'Balance curve' })).toBeNull();
  });

  it('keeps the chart view for the same history entry after a reload', async () => {
    const { user, unmount } = open('/reports/account-year?year=2026');
    await user.click(await screen.findByRole('radio', { name: '12-Month Balance Trajectory' }));
    unmount();
    open('/reports/account-year?year=2026');
    expect(await screen.findByRole('group', { name: '12-Month Balance Trajectory' })).toBeVisible();
  });

  it('shows the latest month in the readout until a point is highlighted', async () => {
    open('/reports/account-year?year=2026');
    await screen.findByRole('group', { name: 'Balance curve' });
    expect(screen.getByText(/^December 2026 · Balance \$550\.00 CAD$/)).toBeInTheDocument();
  });

  it('keeps the order: toolbar, chart card, stats, table, with no header on the tab', async () => {
    open('/reports/account-year?year=2026');
    const picker = await screen.findByRole('combobox', { name: 'Select Account' });
    const card = await screen.findByRole('heading', { name: 'Annual Balance Curve' });
    const stats = screen.getByText('Year Low');
    const grid = await table();
    const before = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(picker, card)).toBe(true);
    expect(before(card, stats)).toBe(true);
    expect(before(stats, grid)).toBe(true);
    expect(screen.queryByRole('heading', { name: 'Account Year Ledger' })).toBeNull();
  });

  it('adds a month at midnight on the last day of March and keeps a picked year', async () => {
    vi.setSystemTime(new Date('2026-04-01T02:58:00Z'));
    open('/reports/account-year?year=2026');
    expect(within(await table()).getAllByRole('row')).toHaveLength(4);
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    await waitFor(() => {
      expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(5);
    });
  });

  it('opens that Account ledger for a month when its name is tapped', async () => {
    const { user, router } = open('/reports/account-year?year=2026');
    await user.click(within(await table()).getByRole('link', { name: 'March' }));
    expect(router.state.location.pathname).toBe(`/reports/ledger/${DEFAULT_ACCOUNT_ID}`);
    expect(router.state.location.search).toBe('?month=2026-03');
    expect(await screen.findByText('Cash · March 2026', { exact: false })).toBeInTheDocument();
  });

  it('counts Transfers, Balance Corrections and every Book, whatever the top bar Book', async () => {
    act(() => {
      useBookScopeStore.setState({ scope: { kind: 'one', bookId: 'home' as BookId } });
    });
    const at = (id: string, date: string, over = {}) =>
      testEntry({
        id: id as EntryId,
        title: id,
        accountId: SAVINGS,
        occurredOn: date as CivilDate,
        ...over,
      });
    const seed = [
      ...ONBOARDED,
      accountStatement(testAccount({ id: SAVINGS, name: 'Savings' })),
      ...bookSeed([testBook({ id: 'shop' as BookId, name: 'Shop', kind: 'business' })]),
      ...entrySeed([
        ...testTransfer('tg1', DEFAULT_ACCOUNT_ID, SAVINGS, {
          amount: 2000 as MinorUnits,
          occurredOn: '2026-03-04' as CivilDate,
        }),
        at('Fix', '2026-05-02', {
          kind: 'balance-correction',
          title: BALANCE_CORRECTION_TITLE,
          categoryId: null,
          direction: 'inflow',
          amount: 500 as MinorUnits,
        }),
        at('Paint', '2026-06-03', { bookId: 'shop' as BookId, amount: 100 as MinorUnits }),
      ]),
    ];
    renderApp({ path: `/reports/account-year?account=${SAVINGS}&year=2026`, seed });
    const rows = within(await table()).getAllByRole('row');
    expect(rowAt(rows, 3).getByText(moneyText('+$20.00 CAD'))).toBeInTheDocument();
    expect(rowAt(rows, 5).getByText('$25.00 CAD')).toBeInTheDocument();
    expect(rowAt(rows, 6).getByText(moneyText('−$1.00 CAD'))).toBeInTheDocument();
    expect(rowAt(rows, 12).getByText('$24.00 CAD')).toBeInTheDocument();
  });

  it('keeps a picked past year across midnight', async () => {
    vi.setSystemTime(new Date('2026-04-01T02:58:00Z'));
    open('/reports/account-year?year=2025');
    expect(await screen.findByText('Opened 2025 at $0.00 CAD')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    expect(screen.getByText('Opened 2025 at $0.00 CAD')).toBeInTheDocument();
  });
});
