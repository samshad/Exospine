import { entrySeed } from '@/db/testing';
import { DEFAULT_ACCOUNT_ID } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { moneyText } from '@/test/money-text';
import { pressEveryWay } from '@/test/press-every-way';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { OLD_CARD, YEAR_SEED } from './helpers/account-year-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { huge, notices, TOO_LARGE } from './helpers/too-large-data';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.matchMedia = ((query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  vi.useRealTimers();
  delete (window as { matchMedia?: unknown }).matchMedia;
  window.sessionStorage.clear();
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

function open(path: string) {
  const rendered = renderApp({ path, historyKey: 'k1', seed: YEAR_SEED });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

describe('Account Year screen states', () => {
  it('keeps each tab’s Account, year and month picks across tab switches', async () => {
    const path = `/reports/account-year?account=${OLD_CARD}&year=2025`;
    const { router } = renderApp({ path, from: '/overview', historyKey: 'k1', seed: YEAR_SEED });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    expect(await screen.findByText('Opened 2025 at $0.00 CAD')).toBeInTheDocument();
    await user.click(await screen.findByRole('tab', { name: 'Monthly Ledger' }));
    await user.click(await screen.findByRole('button', { name: 'Previous month' }));
    expect(router.state.location.search).toBe('?month=2026-11');
    await user.click(screen.getByRole('tab', { name: 'Account Year' }));
    expect(router.state.location.search).toBe(`?account=${OLD_CARD}&year=2025`);
    expect(await screen.findByText('Opened 2025 at $0.00 CAD')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Monthly Ledger' }));
    expect(router.state.location).toMatchObject({
      pathname: '/reports/monthly-ledger',
      search: '?month=2026-11',
    });
    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/overview');
  });

  it('shows the standalone page with its header, for a closed Account too', async () => {
    open(`/accounts/${OLD_CARD}/year-ledger?year=2025`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Account Year Ledger' }),
    ).toBeInTheDocument();
    expect(screen.getByText('View monthly closing balances & curve for the year.')).toBeVisible();
    expect(await screen.findByText('Opened 2025 at $0.00 CAD')).toBeInTheDocument();
    expect(screen.getByText(moneyText('YTD change −$40.00 CAD'))).toBeInTheDocument();
  });

  it('shows an error state for a route Account that does not exist', async () => {
    open('/accounts/nope/year-ledger');
    expect(await screen.findByText('Ledger unavailable')).toBeInTheDocument();
    expect(screen.getByText('The annual ledger could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows the future-year notice with no chart, stats or table', async () => {
    open('/reports/account-year?year=2031');
    expect(await screen.findByText('No months elapsed in 2031')).toBeInTheDocument();
    expect(
      screen.getByText('Select the current or a prior year to inspect closing balances.'),
    ).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText('Year Low')).toBeNull();
    // The toolbar stays so the year can be changed.
    expect(screen.getByRole('button', { name: 'Previous year' })).toBeInTheDocument();
  });

  it('shows no Year Low, Year High or High and Low lines when every month closes the same', async () => {
    open(`/reports/account-year?account=${OLD_CARD}&year=2026`);
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.getByText(/^Opened 2026 at /)).toBeInTheDocument();
    expect(screen.queryByText('Year Low')).toBeNull();
    expect(screen.queryByText('Year High')).toBeNull();
    expect(screen.queryByText(/High:/)).toBeNull();
    expect(screen.queryByText(/Low:/)).toBeNull();
  });

  it('treats a bad year as this year', async () => {
    open('/reports/account-year?year=-5');
    expect(await screen.findByText('Opened 2026 at $0.00 CAD')).toBeInTheDocument();
  });

  it('stops the year arrows at the range, including an address year before the first Entry', async () => {
    const { user } = open('/reports/account-year?year=2025');
    expect(await screen.findByText('Opened 2025 at $0.00 CAD')).toBeInTheDocument();
    // D8: a year before the first Entry reads like any past year, every month flat.
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(12);
    for (const row of rows) {
      expect(within(row).getByText('no activity recorded')).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Previous year' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await pressEveryWay(user, screen.getByRole('button', { name: 'Previous year' }));
    expect(screen.getByText('Opened 2025 at $0.00 CAD')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next year' }));
    expect(await screen.findByText('Opened 2026 at $0.00 CAD')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous year' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Next year' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('offers a closed Account in the picker under the closed group and switches to it', async () => {
    const { user, router } = open(`/reports/account-year?account=${DEFAULT_ACCOUNT_ID}&year=2025`);
    await user.click(await screen.findByRole('combobox', { name: 'Select Account' }));
    const group = await screen.findByRole('group', { name: 'Archived / Closed Accounts' });
    await user.click(within(group).getByRole('option', { name: /Old Card/ }));
    expect(await screen.findByText('Old Card · CAD')).toBeInTheDocument();
    expect(router.state.location.search).toContain(`account=${OLD_CARD}`);
  });

  it('falls back to the preselected Account for a stale ?account= and leaves the address alone', async () => {
    const { router } = open('/reports/account-year?account=gone&year=2026');
    expect(await screen.findByText('Cash · CAD')).toBeInTheDocument();
    expect(await screen.findByText('Opened 2026 at $0.00 CAD')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?account=gone&year=2026');
  });

  it('opens on the first closed Account when none is open', async () => {
    const closed = { sql: 'UPDATE accounts SET is_closed = 1', params: [] };
    renderApp({ path: '/reports/account-year', historyKey: 'k1', seed: [...YEAR_SEED, closed] });
    expect(await screen.findByText('Cash · CAD')).toBeInTheDocument();
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Select Account' })).toHaveTextContent('Cash');
  });

  it('keeps the standalone order and moves the page to the picked Account', async () => {
    const { user, router } = open(`/accounts/${DEFAULT_ACCOUNT_ID}/year-ledger?year=2025`);
    const header = await screen.findByRole('heading', { level: 1, name: 'Account Year Ledger' });
    const picker = screen.getByRole('combobox', { name: 'Select Account' });
    const card = await screen.findByRole('heading', { name: 'Annual Balance Curve' });
    const stats = screen.getByText(/^Opened 2025 at /);
    const grid = screen.getByRole('table');
    const before = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect([before(header, picker), before(picker, card), before(card, stats)]).toEqual([
      true,
      true,
      true,
    ]);
    expect(before(stats, grid)).toBe(true);
    await user.click(picker);
    await user.click(await screen.findByRole('option', { name: /Old Card/ }));
    expect(router.state.location.pathname).toBe(`/accounts/${OLD_CARD}/year-ledger`);
    expect(router.state.location.search).toBe('?year=2025');
    expect(await screen.findByText(moneyText('YTD change −$40.00 CAD'))).toBeInTheDocument();
  });

  it('says so when there are no Accounts', async () => {
    const seed = [...ONBOARDED, { sql: 'DELETE FROM accounts', params: [] }];
    renderApp({ path: '/reports/account-year', historyKey: 'k1', seed });
    expect(await screen.findByText('No accounts available')).toBeInTheDocument();
    expect(
      screen.getByText('Create an account to inspect its monthly closing balances and trajectory.'),
    ).toBeVisible();
  });

  it('shows Too large to show from a too-large month on, with one notice', async () => {
    const seed = [...ONBOARDED, ...entrySeed([huge('big-a'), huge('big-b')])];
    renderApp({ path: '/reports/account-year?year=2026', historyKey: 'k1', seed });
    const rows = within(await screen.findByRole('table')).getAllByRole('row');
    const [november, december] = rows.slice(11).map((row) => within(row));
    expect(november?.queryByText(TOO_LARGE)).toBeNull();
    expect(december?.getAllByText(TOO_LARGE)).toHaveLength(2);
    expect(notices()).toHaveLength(1);
  });

  it('opens the Entry editor over the tab and over the standalone page, and Close returns', async () => {
    for (const path of ['/reports/account-year?year=2026', `/accounts/${OLD_CARD}/year-ledger`]) {
      const { router, user, unmount } = open(path);
      await screen.findByRole('table');
      const [pathname, search] = [router.state.location.pathname, router.state.location.search];
      await act(() =>
        router.navigate('/entries/new', { state: modalState(router.state.location) }),
      );
      const dialog = await screen.findByRole('dialog', { name: 'New entry' });
      expect(screen.getByRole('table', { hidden: true })).toBeInTheDocument();
      const tab = screen.queryByRole('tab', { name: 'Account Year', hidden: true });
      if (pathname.startsWith('/reports')) expect(tab).toHaveAttribute('aria-selected', 'true');
      else expect(tab).toBeNull();
      await user.click(within(dialog).getByRole('button', { name: /close/i }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect([router.state.location.pathname, router.state.location.search]).toEqual([
        pathname,
        search,
      ]);
      unmount();
    }
  });

  it('narrow: stats in a 2 x 2 grid, the switch wraps, the table is fixed (no sideways scroll)', async () => {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    open('/reports/account-year?year=2026');
    const figure = (await screen.findByRole('group', { name: 'Balance curve' })).closest('figure');
    const stats = document.getElementById(figure?.getAttribute('aria-describedby') ?? '');
    expect(stats).toHaveClass('grid', 'grid-cols-2');
    const head = screen.getByRole('radiogroup', { name: 'Chart' }).parentElement;
    expect(head).toHaveClass('flex-wrap');
    expect(screen.getByRole('table')).toHaveClass('table-fixed');
    expect(
      screen.getByRole('combobox', { name: 'Select Account' }).closest('.flex-wrap'),
    ).not.toBeNull();
  });
});
