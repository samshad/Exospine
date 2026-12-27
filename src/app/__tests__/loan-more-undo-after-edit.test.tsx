/** Lend or Borrow more, the Loan edited into Installments, then the Undo of the amount (#700). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { FLEXIBLE, LENT, openLoanPage } from './helpers/loan-action-app';
import { startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
let opened: Awaited<ReturnType<typeof openLoanPage>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

/** Ten times 100.00 from 1 Jan 2027: what is left of 1,000.00 after the Undo of the 100.00. */
const TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((month) => ({
  amount: 10000,
  due_on: `2027-${String(month).padStart(2, '0')}-01`,
}));

it.each([
  ['Borrow more', 'more', FLEXIBLE],
  ['Lend more', 'lend', LENT],
] as const)('%s, an Edit, then Undo: only what is left waits', async (_name, which, seed) => {
  const app = await openLoanPage(seed);
  opened = app;
  await app.fill(which, '100');
  await app.press(which);
  const undo = await screen.findByRole('button', { name: 'Undo' });

  await app.go('/plan/loans/l1/edit');
  const editor = within(await screen.findByRole('dialog', { name: 'Edit loan' }));
  await app.user.click(await editor.findByRole('radio', { name: 'Installments' }));
  await app.user.type(editor.getByLabelText('Number of payments'), '11');
  await app.user.click(editor.getByRole('button', { name: /^Save$/ }));
  await app.settle();
  const waiting = () =>
    app.query<{ amount: number; due_on: string }>(
      `SELECT amount, due_on FROM entries WHERE loan_id = 'l1' AND status = 'scheduled'
        ORDER BY due_on`,
    );
  expect((await waiting()).reduce((sum, row) => sum + row.amount, 0)).toBe(110000);
  expect(undo.isConnected).toBe(true);

  await app.user.click(undo);
  await app.settle();
  expect(await app.stored(which)).toEqual([100000]);
  expect(await waiting()).toEqual(TEN);
  expect(await app.query('SELECT item_id FROM recently_deleted')).toEqual([]);
});
