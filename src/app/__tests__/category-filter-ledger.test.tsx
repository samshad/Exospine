/** "Search categories" in the filters of the Monthly ledger (#988). */
import { moneyText } from '@/test/money-text';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ENTRIES, openAt, openPanel, type FilterApp } from './helpers/category-filter';
import { FULL_PERSON, OLD_PERSON, onToday, used } from './helpers/category-picker';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const LEDGER = '/reports/monthly-ledger?month=2026-12';
const open = () => openAt(LEDGER, [...FULL_PERSON, ...ENTRIES]);

/** The month shows `count` lines and these totals. */
async function month(count: string, totals: string) {
  expect(
    await screen.findByRole('heading', { name: `December 2026 Monthly Spending List (${count})` }),
  ).toBeInTheDocument();
  await waitFor(() => {
    expect(screen.getByRole('group', { name: 'Summary' })).toHaveTextContent(moneyText(totals));
  });
}

/** The totals and the ticks are still there after Reload, and after leaving and pressing Back. */
async function stays(app: FilterApp, count: string, totals: string, ticks: string[]) {
  const check = async () => {
    await month(count, totals);
    const panel = await openPanel(app);
    expect(panel.ticked().sort()).toEqual(ticks);
    await panel.close();
  };
  app.reload();
  await check();
  await app.go('/entries');
  await screen.findByRole('button', { name: 'More filters' });
  await app.back();
  await check();
}

describe('Searching in the ledger filters', () => {
  it('totals exactly two Categories picked through the search (R19)', async () => {
    const app = open();
    await month('8 entries', 'Income $128.00 CAD · Expense $127.00 CAD');
    const panel = await openPanel(app);
    await panel.type('dentist');
    await panel.toggle('Health');
    await panel.type('pets');
    await panel.toggle('Pets');
    expect(panel.expense()).toEqual(['Health', 'Pets']);
    await panel.apply();

    await month('4 entries', 'Income $0.00 CAD · Expense $15.00 CAD');
    await stays(app, '4 entries', 'Income $0.00 CAD · Expense $15.00 CAD', ['Health', 'Pets']);
  });

  it('totals a Subcategory ticked while the search hides other rows (R19)', async () => {
    const app = open();
    const panel = await openPanel(app);
    await panel.type('dentist');
    await panel.toggle('Health');
    await panel.type('gift');
    await panel.toggle('Dentist');
    await panel.apply();

    await month('1 entry', 'Income $0.00 CAD · Expense $1.00 CAD');
    await stays(app, '1 entry', 'Income $0.00 CAD · Expense $1.00 CAD', ['Dentist', 'Health']);
  });

  it('totals everything else with "Not these categories" (R19)', async () => {
    const app = open();
    const panel = await openPanel(app);
    await panel.type('dentist');
    await panel.toggle('Health');
    await panel.type('pets');
    await panel.toggle('Pets');
    await panel.flip('Not these categories');
    await panel.type('downtown');
    await panel.apply();

    const totals = 'Income $128.00 CAD · Expense $112.00 CAD';
    await month('4 entries', totals);
    await stays(app, '4 entries', totals, ['Health', 'Not these categories', 'Pets']);
  });

  it('has no field for a person with the old 12, and picks as before (R19)', async () => {
    const app = openAt(LEDGER, [
      ...OLD_PERSON,
      ...used('cat-transport', 2),
      ...used('cat-health', 1),
    ]);
    await month('3 entries', 'Expense $36.00 CAD');
    const panel = await openPanel(app);
    expect(panel.box('Transport')).toBeInTheDocument();
    expect(panel.queryField()).toBeNull();
    await panel.toggle('Transport');
    await panel.apply();

    await month('2 entries', 'Expense $24.00 CAD');
    app.reload();
    await month('2 entries', 'Expense $24.00 CAD');
    expect((await openPanel(app)).ticked()).toEqual(['Transport']);
  });
});
