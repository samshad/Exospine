import { createSavedReportStatements } from '@/db/repositories/saved-reports-repository';
import { bookSeed, entrySeed, testBook, testEntry } from '@/db/testing';
import {
  type BookId,
  type CivilDate,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  type EntryId,
  type SavedReportId,
  utcMillis,
} from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { LEDGER_SEED } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

function setWide(wide: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: wide,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

function pageHeader(title: HTMLElement): HTMLElement {
  const header = title.closest('header');
  if (header === null) throw new Error('The page header is missing');
  return header;
}

beforeEach(() => {
  setWide(true);
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});
afterEach(() => {
  vi.useRealTimers();
  window.sessionStorage.clear();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe('Reports hub', () => {
  it('lists Reports after Plan at wide and narrow widths and opens /reports', async () => {
    for (const wide of [true, false]) {
      setWide(wide);
      const { router, unmount } = renderApp({ path: '/reports', seed: ONBOARDED });
      expect(await screen.findByRole('heading', { name: 'Reports' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/reports/monthly-ledger');
      const nav = screen.getByRole('navigation', { name: 'Workspaces' });
      expect(
        within(nav)
          .getAllByRole('link')
          .map((link) => link.textContent),
      ).toEqual(['Overview', 'Entries', 'Accounts', 'Plan', 'Reports']);
      expect(within(nav).getByRole('link', { name: 'Reports' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      unmount();
    }
  });

  it('shows the header texts, then the tab row, in that order', async () => {
    renderApp({ path: '/reports', seed: ONBOARDED });
    const title = await screen.findByRole('heading', { name: 'Reports' });
    const header = pageHeader(title);
    expect(within(header).getByText('Reports', { selector: 'p' })).toHaveClass('uppercase');
    expect(
      within(header).getByText('Monthly spending lists, yearly balances, and category breakdowns.'),
    ).toBeInTheDocument();
    const tabList = screen.getByRole('tablist', { name: 'Reports' });
    expect(header.compareDocumentPosition(tabList) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('has "Summary" then "Custom Report" as the action buttons, linking to their pages', async () => {
    renderApp({ path: '/reports', seed: ONBOARDED });
    const title = await screen.findByRole('heading', { name: 'Reports' });
    const header = pageHeader(title);
    const actions = within(header).getAllByRole('link');
    expect(actions.map((link) => link.textContent)).toEqual(['Summary', 'Custom Report']);
    expect(actions[0]).toHaveAttribute('href', '/reports/summary');
    expect(actions[1]).toHaveAttribute('href', '/reports/custom');
  });

  it('adds Saved Report chips after "Custom Report": 1, 2 and 5 reports', async () => {
    for (const [names, extra] of [
      [['One'], ['One']],
      [
        ['One', 'Two'],
        ['One', 'Two', 'All saved (2)'],
      ],
      [
        ['A', 'B', 'C', 'D', 'E'],
        ['A', 'B', 'C', 'D', 'All saved (5)'],
      ],
    ] as const) {
      const rows = [...names].reverse().flatMap((name, i) =>
        createSavedReportStatements(
          {
            id: `r-${name}-${String(i)}` as SavedReportId,
            name,
            state: { version: 1, filter: EMPTY_REPORT_FILTER, view: DEFAULT_VIEW_SETTINGS },
            sortOrder: 0,
            createdAt: utcMillis(1),
            updatedAt: utcMillis(1),
          },
          utcMillis(1),
        ),
      );
      const { unmount } = renderApp({ path: '/reports', seed: [...ONBOARDED, ...rows] });
      const title = await screen.findByRole('heading', { name: 'Reports' });
      await screen.findByRole('link', { name: names[0] });
      expect(
        within(pageHeader(title))
          .getAllByRole('link')
          .map((link) => link.textContent),
      ).toEqual(['Summary', 'Custom Report', ...extra]);
      unmount();
    }
  });

  it('wraps the action buttons at 320 px', async () => {
    renderApp({ path: '/reports', seed: ONBOARDED });
    const title = await screen.findByRole('heading', { name: 'Reports' });
    const row = within(pageHeader(title)).getByRole('link', {
      name: 'Custom Report',
    }).parentElement;
    expect(row).toHaveClass('flex', 'flex-wrap');
  });

  it('chooses the "Monthly Ledger" tab and renders only that panel', async () => {
    renderApp({ path: '/reports', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Reports' });
    const tabs = within(screen.getByRole('tablist', { name: 'Reports' })).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Monthly Ledger',
      'Account Year',
      'Category',
    ]);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
    expect(tabs[2]).toHaveAttribute('aria-selected', 'false');
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
  });

  it('moves between the three tabs with the arrow keys', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({ path: '/reports', seed: ONBOARDED });
    const tab = (name: string) => screen.getByRole('tab', { name });
    await screen.findByRole('tab', { name: 'Monthly Ledger' });
    act(() => {
      tab('Monthly Ledger').focus();
    });
    await user.keyboard('{ArrowRight}');
    expect(router.state.location.pathname).toBe('/reports/account-year');
    expect(tab('Account Year')).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(router.state.location.pathname).toBe('/reports/category');
    await waitFor(() => {
      expect(tab('Category')).toHaveAttribute('aria-selected', 'true');
    });
    await user.keyboard('{ArrowLeft}');
    expect(router.state.location.pathname).toBe('/reports/account-year');
  });

  it('switches tabs by replacing the entry, keeps the chart view, and Back leaves Reports', async () => {
    const user = userEvent.setup();
    const { router } = renderApp({
      path: '/reports',
      from: '/overview',
      historyKey: 'k1',
      seed: ONBOARDED,
    });
    await user.click(await screen.findByRole('tab', { name: 'Account Year' }));
    expect(router.state.location.pathname).toBe('/reports/account-year');
    await user.click(await screen.findByRole('radio', { name: '12-Month Balance Trajectory' }));
    await user.click(screen.getByRole('tab', { name: 'Monthly Ledger' }));
    expect(router.state.location.pathname).toBe('/reports/monthly-ledger');
    await user.click(screen.getByRole('tab', { name: 'Account Year' }));
    expect(await screen.findByRole('radio', { name: '12-Month Balance Trajectory' })).toBeChecked();
    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/overview');
  });

  it('keeps the ledger Book and Filters across a tab switch, and Back still leaves Reports', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
    const shop = 'shop' as BookId;
    const paint = { id: 'Paint' as EntryId, bookId: shop, occurredOn: '2026-12-04' as CivilDate };
    const seed = [
      ...LEDGER_SEED,
      ...bookSeed([testBook({ id: shop, name: 'Beta Shop', kind: 'business' })]),
      ...entrySeed([testEntry({ ...paint, title: 'Paint' })]),
    ];
    const { router } = renderApp({ path: '/reports', from: '/overview', historyKey: 'k1', seed });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const heading = (count: string) =>
      screen.findByRole('heading', { name: `December 2026 Monthly Spending List (${count})` });
    const home = () => within(screen.getByRole('tabpanel')).getByRole('radio', { name: 'Home' });
    await heading('8 entries');
    await user.click(home());
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Groceries' }));
    await user.click(screen.getByRole('checkbox', { name: 'Cash' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    await heading('2 entries');
    await user.click(screen.getByRole('tab', { name: 'Account Year' }));
    await screen.findByRole('table');
    await user.click(screen.getByRole('tab', { name: 'Monthly Ledger' }));
    await heading('2 entries');
    expect(screen.getByRole('button', { name: 'Filters (2)' })).toBeInTheDocument();
    expect(home()).toBeChecked();
    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/overview');
  });

  it('narrow: the bottom bar holds five equal tabs with full labels and no cut or scroll', async () => {
    setWide(false);
    renderApp({ path: '/reports', seed: ONBOARDED });
    await screen.findByRole('heading', { name: 'Reports' });
    const bar = screen.getByRole('navigation', { name: 'Workspaces' });
    const items = within(bar).getAllByRole('listitem');
    expect(items).toHaveLength(5);
    for (const item of items) expect(item).toHaveClass('flex-1');
    expect(items.map((item) => item.textContent)).toEqual([
      'Overview',
      'Entries',
      'Accounts',
      'Plan',
      'Reports',
    ]);
    expect(bar.innerHTML).not.toContain('truncate');
    expect(bar.innerHTML).not.toContain('overflow-x');
  });
});
