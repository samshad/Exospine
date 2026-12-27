/**
 * The Undo of an earlier payment, after a Respread, also takes the Respread's new Installment away.
 * The hold does not know that row at the press, so a person can still act on it while the Undo is
 * kept (#700).
 */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { binned, paid, payments, press, waits } from './helpers/kept-loan-undo';
import { type App, paidHundred, respread } from './helpers/loan-later-action';
import { editor, startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

let opened: App | undefined;
beforeEach(startClock);
// A kept save holds its Loan module-wide until the Save Tracker lets it go.
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const NOT_RECORDED =
  'This payment was not recorded. Look at your payments before you record it again.';
/** 750.00 of 1,000.00 is paid: what the Undo of the 100.00 leaves. */
const UNDONE = [paid, paid, paid, waits('2027-03-05')];

/**
 * Record Payment 100.00, Respread (150.00 waits), then the Undo of the 100.00 while storage
 * refuses. Gives the id of the Respread's row, which is still stored.
 */
async function trimUndoKept() {
  const app = await paidHundred();
  opened = app;
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await respread(app);
  const rows = await app.query<{ id: string; amount: number; due_on: string }>(
    "SELECT id, amount, due_on FROM entries WHERE loan_id = 'l1' AND status = 'scheduled'",
  );
  expect(rows).toMatchObject([{ amount: 15000, due_on: '2027-04-05' }]);
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  expect(app.unsaved()).toBe(1);
  return { app, rowId: rows[0]?.id ?? '' };
}

async function openRow(app: App, rowId: string) {
  await app.go(`/entries/${rowId}`);
  const dialog = within(await editor('Edit entry'));
  await app.settle();
  return dialog;
}

async function mend(app: App) {
  await app.mend();
  await app.settle();
  expect(app.unsaved()).toBe(0);
}

const notRecorded = () => screen.findAllByText(NOT_RECORDED);

it('Delete of that row is stored: it lies in Recently Deleted and cannot come back on top', async () => {
  const { app, rowId } = await trimUndoKept();
  const dialog = await openRow(app, rowId);
  // The editor changes no amount of a Loan row: Delete and Mark paid are what it offers.
  expect(dialog.getByLabelText('Amount')).toBeDisabled();
  expect(dialog.queryByRole('button', { name: 'Save' })).toBeNull();
  await app.user.click(dialog.getByRole('button', { name: 'Delete' }));
  await app.settle();
  await mend(app);

  const deleted = () => app.query('SELECT item_id, amount_minor, entry_date FROM recently_deleted');
  const inBin = [{ item_id: rowId, amount_minor: 15000, entry_date: '2027-04-05' }];
  expect(await payments(app)).toEqual(UNDONE);
  expect(await deleted()).toEqual(inBin);

  await app.go('/settings/recently-deleted');
  await app.settle();
  await press(app, /^Restore/);
  await app.settle();
  expect(await screen.findByText(/together are more than is left on the loan/)).toBeVisible();
  expect(await payments(app)).toEqual(UNDONE);
  expect(await deleted()).toEqual(inBin);
});

it('Mark paid of that row is refused in words and pays nothing', async () => {
  const { app, rowId } = await trimUndoKept();
  const dialog = await openRow(app, rowId);
  await app.user.click(dialog.getByRole('button', { name: 'Mark paid' }));
  await app.settle();
  await mend(app);
  expect(await payments(app)).toEqual(UNDONE);
  expect(await binned(app)).toEqual([]);
  expect((await notRecorded()).length).toBeGreaterThan(0);
});

it('Pay now of that row is refused in words and pays nothing', async () => {
  const { app } = await trimUndoKept();
  await app.go('/entries/scheduled');
  await press(app, 'Pay now');
  await app.settle();
  await mend(app);
  expect(await payments(app)).toEqual(UNDONE);
  expect(await binned(app)).toEqual([]);
  expect((await notRecorded()).length).toBeGreaterThan(0);
});
