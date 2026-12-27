import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { LEDGER_SEED } from './helpers/ledger-seed';
import { renderApp } from './helpers/render-app';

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

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  setWide(true);
});
afterEach(() => {
  vi.useRealTimers();
  delete (window as { matchMedia?: unknown }).matchMedia;
  act(() => {
    useBookScopeStore.setState({ scope: { kind: 'all' } });
  });
});

function open(path = '/reports') {
  const rendered = renderApp({ path, seed: LEDGER_SEED });
  return { ...rendered, user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }) };
}

const HEADING = 'December 2026 Monthly Spending List (7 entries)';

describe('Monthly Ledger', () => {
  it('shows its header, toolbar, heading and totals in that order', async () => {
    open();
    const heading = await screen.findByRole('heading', { name: HEADING });
    const title = screen.getByRole('heading', { name: 'Monthly Notebook Ledger' });
    expect(screen.getByText('Monthly Journal')).toHaveClass('uppercase');
    const filters = screen.getByRole('button', { name: 'Filters' });
    const summary = await screen.findByRole('group', { name: 'Summary' });
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(title, filters)).toBe(true);
    expect(follows(filters, heading)).toBe(true);
    expect(follows(heading, summary)).toBe(true);
  });

  it('lists the month oldest first with tags, and leaves out other months and waiting Entries', async () => {
    open();
    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell')[0]?.textContent)).toEqual([
      '3',
      '5',
      '6',
      '7',
      '8',
      '9',
    ]);
    const text = (index: number) => rows[index]?.textContent ?? '';
    expect(text(0)).toContain('Coffee');
    expect(text(2)).toContain('Transfer');
    expect(text(2)).toContain('Cash → Savings');
    expect(text(3)).toContain('Balance correction');
    expect(text(4)).toContain('Loan payment');
    expect(within(table).queryByText('Old')).toBeNull();
    expect(within(table).queryByText('Waiting')).toBeNull();
    expect(within(table).queryByText('Skipped')).toBeNull();
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual(['Day', 'Description', 'Account', 'Total']);
  });

  it('totals per currency under the list, with the Transfer out of them and corrections shown', async () => {
    open();
    const summary = await screen.findByRole('group', { name: 'Summary' });
    await waitFor(() => {
      expect(summary.textContent).toMatch(/USD/);
    });
    expect(summary.textContent).toContain('Corrections in $5.00 CAD');
    expect(summary.textContent.match(/Corrections/g)).toHaveLength(1);
    expect(summary.textContent).not.toMatch(/20\.00/);
  });

  it('shows no Corrections lines in a month without a Balance Correction', async () => {
    open('/reports?month=2026-11');
    await screen.findByRole('heading', {
      name: 'November 2026 Monthly Spending List (1 entry)',
    });
    const summary = await screen.findByRole('group', { name: 'Summary' });
    await waitFor(() => {
      expect(summary.textContent).toMatch(/Expense/);
    });
    expect(summary.textContent).not.toMatch(/Corrections/);
  });

  it('draws cards without a table or sideways scroll on a narrow screen', async () => {
    setWide(false);
    open();
    await screen.findByRole('heading', { name: HEADING });
    expect(screen.queryByRole('table')).toBeNull();
    expect(await screen.findByText('Coffee')).toBeInTheDocument();
    const section = screen.getByRole('heading', { name: HEADING }).parentElement;
    expect(section?.className ?? '').not.toMatch(/overflow-x/);
  });

  it('opens the Entry editor over the hub from a row, and Close returns to the same month', async () => {
    const { router, user } = open('/reports?month=2026-12');
    await user.click(await screen.findByText('Coffee'));
    const dialog = await screen.findByRole('dialog');
    expect(router.state.location.pathname).toMatch(/^\/entries\//);
    // The hub and the ledger stay drawn behind the dialog.
    expect(screen.getByRole('heading', { name: HEADING, hidden: true })).toBeInTheDocument();
    expect(
      await screen.findByRole('tablist', { name: 'Reports', hidden: true }),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /close/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(router.state.location.pathname).toBe('/reports/monthly-ledger');
    expect(router.state.location.search).toBe('?month=2026-12');
    expect(screen.getByRole('heading', { name: HEADING })).toBeInTheDocument();
  });
});
