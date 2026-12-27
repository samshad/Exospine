import { bookSeed, entrySeed, testBook } from '@/db/testing';
import type { BookId, BookScope, MinorUnits } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { moneyText } from '@/test/money-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { controlledStart } from './helpers/controlled-start';
import { dec } from './helpers/ledger-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { block, endSummaryDay, openSummary, row, startSummaryDay } from './helpers/summary-screen';
import { SUMMARY_SEED } from './helpers/summary-seed';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const SHOP = testBook({ id: 'shop' as BookId, name: 'Beta Shop', kind: 'business', sortOrder: 1 });
const HOME: BookScope = { kind: 'one', bookId: 'home' as BookId };
const SEED = [
  ...SUMMARY_SEED,
  ...bookSeed([SHOP]),
  ...entrySeed([dec('Paint', '2026-12-04', { bookId: SHOP.id, amount: 400 as MinorUnits })]),
];

beforeEach(() => {
  startSummaryDay();
});
afterEach(endSummaryDay);

const open = openSummary;

describe('Summary', () => {
  it('shows one block per currency and never adds them together', async () => {
    open();
    expect(await row('CAD', 'Income')).toBe('Income$500.00 CAD');
    expect(await row('CAD', 'Expense')).toBe('Expense$15.00 CAD');
    expect(await row('CAD', 'Net')).toBe(moneyText('Net+$485.00 CAD'));
    expect(await row('USD', 'Expense')).toBe('Expense$7.00 USD');
    expect(await row('USD', 'Income')).toBe('Income$0.00 USD');
  });

  it('shows Lent and Borrowed as still owed, and the five kinds of line stay out', async () => {
    open();
    expect(await row('CAD', 'Lent')).toBe('Lent$970.00 CAD');
    expect(await row('CAD', 'Borrowed')).toBe('Borrowed$0.00 CAD');
  });

  it('follows the top bar Book live', async () => {
    open('/reports/summary', SEED);
    expect(await row('CAD', 'Expense')).toBe('Expense$19.00 CAD');
    act(() => {
      useBookScopeStore.setState({ scope: HOME });
    });
    await waitFor(async () => {
      expect(await row('CAD', 'Expense')).toBe('Expense$15.00 CAD');
    });
  });

  it('changes only the headline when the mode switches', async () => {
    const { user } = open();
    const cad = await block('CAD');
    expect(within(cad).getByText('Total spending')).toBeInTheDocument();
    expect(within(cad).getByText('$15.00 CAD', { selector: 'p span, p' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Net total' }));
    expect(within(cad).getByText('Net total')).toBeInTheDocument();
    expect(within(cad).queryByText('Total spending')).toBeNull();
    expect(await row('CAD', 'Expense')).toBe('Expense$15.00 CAD');
    expect(await row('CAD', 'Net')).toBe(moneyText('Net+$485.00 CAD'));
  });

  it('says there is nothing to summarise', async () => {
    open('/reports/summary', ONBOARDED);
    expect(await screen.findByText('Nothing to summarise')).toBeInTheDocument();
    expect(
      screen.getByText('No income or expenses for these Accounts in this period.'),
    ).toBeInTheDocument();
  });

  it('says the summary could not load, and shows it after Retry', async () => {
    const controlled = controlledStart(SEED);
    controlled.control.failReads = /FROM entries/;
    renderApp({ path: '/reports/summary', start: controlled.start });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    expect(await screen.findByText('Summary unavailable')).toBeInTheDocument();
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('The summary could not be loaded.')).toBeInTheDocument();
    controlled.control.failReads = null;
    await act(async () => {
      await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    });
    expect(await block('CAD')).toBeInTheDocument();
    expect(screen.queryByText('Summary unavailable')).toBeNull();
  });

  it('keeps the picked mode after going to Scheduled and Back', async () => {
    const { user, router } = open();
    await block('CAD');
    await user.click(screen.getByRole('radio', { name: 'Net total' }));
    await user.click(within(await block('CAD')).getByRole('link', { name: /^Overdue/ }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/entries/scheduled');
    });
    expect(router.state.location.search).toBe('?overdue=1');
    await act(async () => {
      await router.navigate(-1);
    });
    const cad = await block('CAD');
    expect(within(cad).getByText('Net total')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Net total' })).toBeChecked();
  });

  it('keeps the period and chips behind the editor and leaves the address alone', async () => {
    const { user, router } = open('/reports/summary?period=2026-12&accounts=cash');
    await user.click(await screen.findByRole('button', { name: /^Cash/ }));
    const search = router.state.location.search;
    await act(() => router.navigate('/entries/new', { state: modalState(router.state.location) }));
    await screen.findByRole('dialog', { name: 'New entry' });
    expect(screen.getByText('Dec 2026')).toBeInTheDocument();
    expect(search).toBe('?period=2026-12&accounts=default');
    expect(router.state.location.state).toMatchObject({
      background: `/reports/summary${search}`,
    });
    expect(
      screen.getAllByRole('button', { name: /^Cash/, pressed: true, hidden: true }).length,
    ).toBeGreaterThan(0);
  });

  it('shows the Cycle for the stored start day', async () => {
    const { user } = open('/reports/summary', [
      ...SUMMARY_SEED,
      {
        sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('cycleStartDay', '10', 1)",
        params: [],
      },
    ]);
    await block('CAD');
    await user.click(screen.getByRole('tab', { name: 'Cycle' }));
    expect(await screen.findByText('Dec 10, 2026 – Jan 9, 2027')).toBeInTheDocument();
  });
});
