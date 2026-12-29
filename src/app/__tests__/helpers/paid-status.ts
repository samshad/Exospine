/** A ledger of paid, waiting and skipped Entries for the paid status filter (#384). */
import type { SqlValue, StartupResult, Statement } from '@/db';
import {
  accountStatement,
  categorySeed,
  entrySeed,
  loanStatement,
  testAccount,
  testCategory,
  testEntry,
  testLoan,
  testTransfer,
} from '@/db/testing';
import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
  type LoanId,
  type MinorUnits,
} from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './render-app';

export const startClock = () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
};

const day = (value: string) => value as CivilDate;
const SAVINGS = 'sav' as AccountId;
const PAY = 'cat-pay' as CategoryId;

const row = (title: string, date: string, cents: number, over: Partial<Entry> = {}) =>
  testEntry({
    id: title as EntryId,
    title,
    occurredOn: day(date),
    amount: cents as MinorUnits,
    ...over,
  });
const waiting = (due: string): Partial<Entry> => ({
  status: 'scheduled',
  scheduleKind: 'upcoming',
  dueOn: day(due),
});

/**
 * Paid: Coffee 12.00, Netflix 20.00 (a paid Subscription), Salary 500.00 in. Not paid: Rent 1000.00,
 * Instalment 250.00 (a waiting loan payment), Move (a scheduled Transfer). Skipped: Gym 45.00.
 */
export const paidSeed = (): Statement[] => [
  ...ONBOARDED,
  accountStatement(testAccount({ id: SAVINGS, name: 'Savings' })),
  loanStatement(testLoan({ id: 'l1' as LoanId, name: 'Car loan', direction: 'borrowed' })),
  ...categorySeed([testCategory({ id: PAY, name: 'Pay', kind: 'income' })]),
  ...entrySeed([
    row('Coffee', '2026-12-02', 1200),
    row('Netflix', '2026-12-03', 2000, { scheduleKind: 'subscription' }),
    row('Salary', '2026-12-04', 50000, { direction: 'inflow', categoryId: PAY }),
    // Listed by its Date, 8 Dec, not by its Due date, 24 Dec.
    row('Rent', '2026-12-08', 100000, waiting('2026-12-24')),
    row('Instalment', '2026-12-09', 25000, {
      ...waiting('2026-12-09'),
      kind: 'loan-payment',
      loanId: 'l1',
      categoryId: null,
    }),
    ...testTransfer('Move', DEFAULT_ACCOUNT_ID, SAVINGS, {
      ...waiting('2026-12-10'),
      title: 'Move',
      occurredOn: day('2026-12-10'),
      amount: 3000 as MinorUnits,
    }),
    row('Gym', '2026-12-11', 4500, { status: 'skipped', scheduleKind: 'repeating' }),
  ]),
];

export const PAID = ['Coffee', 'Netflix', 'Salary'];
export const NOT_PAID = ['Instalment', 'Move', 'Rent'];
export const SKIPPED = ['Gym'];
const ALL = [...PAID, ...NOT_PAID, ...SKIPPED];

export const NOTE = 'Totals count paid entries only.';

/** The row buttons titled `title`; a Transfer is listed once. */
export const rowsTitled = (title: string) =>
  screen.queryAllByRole('button', { name: new RegExp(title) });

export async function listed(shown: readonly string[]) {
  await waitFor(() => {
    expect(ALL.filter((title) => rowsTitled(title).length > 0).sort()).toEqual([...shown].sort());
  });
}

type Database = Extract<StartupResult, { kind: 'ready' }>['database'];

export function openPaid(path = '/entries', historyKey = 'k1', seed: Statement[] = paidSeed()) {
  const opened: Database[] = [];
  const base = memoryStart(seed);
  const start = async () => {
    const result = await base();
    if (result.kind === 'ready') opened.push(result.database);
    return result;
  };
  const view = renderApp({ path, historyKey, start });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const stored = () =>
    opened[0]?.client.query<Record<string, SqlValue>>('SELECT * FROM entries ORDER BY id') ??
    Promise.resolve([]);
  return { ...view, user, stored };
}

export type Opened = ReturnType<typeof openPaid>;

export const press = async ({ user }: Opened, name: string | RegExp) => {
  await user.click(await screen.findByRole('button', { name }));
};

export async function openPanel(app: Opened) {
  await press(app, /^More filters/);
  return within(await screen.findByRole('dialog', { name: 'Filters' }));
}

/** Ticks `names` in the Filters panel and presses Apply. */
export async function choose(app: Opened, ...names: string[]) {
  const panel = await openPanel(app);
  for (const name of names) await app.user.click(panel.getByRole('checkbox', { name }));
  await app.user.click(panel.getByRole('button', { name: 'Apply' }));
}

/** The names of the filter chips, in the order they are shown. */
export const chips = () =>
  screen
    .queryAllByRole('button', { name: /^Remove filter:/ })
    .map((chip) => (chip.getAttribute('aria-label') ?? chip.textContent).trim());
