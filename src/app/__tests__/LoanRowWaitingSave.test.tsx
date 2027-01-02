/** A waiting loan forgiveness row beside waiting Installments, which only a Backup brings, in the editor (#700). */
import { type StartupResult } from '@/db';
import { getLoan } from '@/db/repositories/loans-repository';
import { entrySeed } from '@/db/testing';
import { loanRow, loanStatement, testLoan } from '@/db/testing/loan-fixture';
import { type CivilDate, type LoanId } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { pressDelete } from './helpers/press-delete';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  window.sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

const CAR = 'l-car' as LoanId;
const waits = (day: string) =>
  ({
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: day as CivilDate,
    dueOn: day as CivilDate,
    accountId: null,
  }) as const;
const ROWS = [
  loanRow('start', CAR, 'loan-principal', 100000, { direction: 'inflow' }),
  loanRow('w1', CAR, 'loan-forgiveness', 20000, { ...waits('2026-12-10'), direction: 'inflow' }),
  ...['2027-01-10', '2027-02-10', '2027-03-10', '2027-04-10'].map((day, index) =>
    loanRow(`i${String(index + 1)}`, CAR, 'loan-payment', 25000, waits(day)),
  ),
];

function open() {
  const opened: Extract<StartupResult, { kind: 'ready' }>['database'][] = [];
  const base = memoryStart([
    ...ONBOARDED,
    loanStatement(testLoan({ id: CAR, name: 'Car loan', direction: 'borrowed' })),
    ...entrySeed(ROWS),
  ]);
  renderApp({
    path: '/entries/w1',
    start: async () => {
      const result = await base();
      if (result.kind === 'ready') opened.push(result.database);
      return result;
    },
  });
  const stored = async () => {
    const [database] = opened;
    if (database === undefined) throw new Error('The app is not open yet');
    const loan = await getLoan(database.client, CAR);
    const rows = await database.client.query<{ id: string; status: string; amount: number }>(
      'SELECT id, status, amount FROM entries ORDER BY id',
    );
    return {
      rows: rows.map((row) => `${row.id} ${row.status} ${String(row.amount)}`),
      loan: `started ${String(loan?.started)}, paid ${String(loan?.paid)}, forgiven ${String(loan?.forgiven)}, left ${String(loan?.remaining)}`,
    };
  };
  return { user: userEvent.setup({ advanceTimers: vi.advanceTimersByTime }), stored };
}

const AMOUNTS = 'started 100000, paid 0, forgiven 0, left 100000';
const INSTALLMENTS = [1, 2, 3, 4].map((n) => `i${String(n)} scheduled 25000`);

it('is locked with its banner: no amount to change, no Save, nothing stored', async () => {
  const { user, stored } = open();
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  expect(
    await within(dialog).findByText(
      "This loan entry is never paid. Delete it if you don't need it.",
    ),
  ).toBeVisible();
  expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull();
  expect(within(dialog).getByRole('button', { name: 'Delete' })).toBeEnabled();
  const amount = within(dialog).getByLabelText('Amount');
  await user.type(amount, '300');
  expect(amount).toHaveValue('200.00');
  expect(await stored()).toEqual({
    rows: [...INSTALLMENTS, 'start posted 100000', 'w1 scheduled 20000'],
    loan: AMOUNTS,
  });
});

it('is deleted without moving an Installment or an amount', async () => {
  const { user, stored } = open();
  const dialog = await screen.findByRole('dialog', { name: 'Edit entry' });
  await pressDelete(user, dialog);
  expect(await screen.findByText('Entry deleted')).toBeVisible();
  expect(await stored()).toEqual({ rows: [...INSTALLMENTS, 'start posted 100000'], loan: AMOUNTS });
});
