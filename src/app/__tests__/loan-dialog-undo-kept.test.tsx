/** A row of a Forgive or a Respread changed while its Undo is kept (#700). */
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BOTH, openLoan, type Which } from './helpers/forgive-respread-app';
import { editor, startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

type App = Awaited<ReturnType<typeof openLoan>>;

const row = (kind: string, status: string, amount: number, due_on: string | null) => ({
  kind,
  status,
  amount,
  due_on,
});
const waits = (due_on: string, amount = 25000) => row('loan-payment', 'scheduled', amount, due_on);
/** The Loan as it was before the press: the Undo gives exactly this. */
const BEFORE = [
  waits('2026-12-05'),
  waits('2027-01-05'),
  waits('2027-02-05'),
  waits('2027-03-05', 20000),
];

/** The Loan's rows but the Principal, and how many items are in Recently Deleted. */
const stored = async (app: App) => ({
  rows: await app.query(
    `SELECT kind, status, amount, due_on FROM entries
      WHERE loan_id = 'l1' AND kind <> 'loan-principal' ORDER BY status, due_on`,
  ),
  binned: (await app.query('SELECT item_id FROM recently_deleted')).length,
});
const RIGHT = { rows: BEFORE, binned: 0 };

/** The action, then its Undo while storage refuses. `made` is a row the action wrote. */
async function undoKept(which: Which) {
  const app = await openLoan(which);
  await app.press();
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  const [made] = await app.query<{ id: string }>(
    `SELECT id FROM entries WHERE loan_id = 'l1' AND id NOT IN ('i1', 'i2', 'i3', 'i4', 'i5')
      ORDER BY due_on`,
  );
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  expect(app.unsaved()).toBe(1);
  return { app, madeId: made?.id ?? '' };
}

async function deleteWhileKept(which: Which) {
  const { app, madeId } = await undoKept(which);
  await app.go(`/entries/${madeId}`);
  const dialog = await editor('Edit entry');
  await app.user.click(await within(dialog).findByRole('button', { name: 'Delete' }));
  await app.settle();
  return app;
}

describe.each(BOTH)('%s whose Undo is kept', (which) => {
  it('control: the kept Undo alone gives the plan back', async () => {
    const { app } = await undoKept(which);
    await app.mend();
    expect(await stored(app)).toEqual(RIGHT);
  });

  it('a Delete of a row it made waits for the Undo', async () => {
    const app = await deleteWhileKept(which);
    await app.mend();
    expect(await stored(app)).toEqual(RIGHT);
  });

  it('a Delete and then a Restore do not bring back what was undone', async () => {
    const app = await deleteWhileKept(which);
    await app.mend();
    await app.go('/settings/recently-deleted');
    await act(() => new Promise<void>((done) => setTimeout(done, 300)));
    const [restore] = screen.queryAllByRole('button', { name: /^Restore/ });
    if (restore !== undefined) await app.user.click(restore);
    await app.settle();
    expect(await stored(app)).toEqual(RIGHT);
  });
});

/** Record payment of 250.00 on the Loan page, when the page offers it. */
async function recordPayment(app: App) {
  await app.go('/plan/loans');
  await app.go('/plan/loans/l1');
  await app.settle();
  const [button] = screen.queryAllByRole('button', { name: 'Record Payment' });
  if (button === undefined) return false;
  await app.user.click(button);
  const dialog = within(await screen.findByRole('dialog', { name: 'Pay loan' }));
  await app.user.type(await dialog.findByLabelText('Amount'), '250');
  await app.user.click(dialog.getByRole('button', { name: 'Pay' }));
  await app.settle();
  return true;
}

it('a forgiven Loan with its Undo kept offers no Record payment', async () => {
  const { app } = await undoKept('Forgive remaining');
  expect(await recordPayment(app)).toBe(false);
  await app.mend();
  expect(await stored(app)).toEqual(RIGHT);
});

it('Record payment while a Respread Undo is kept waits, and pays nothing', async () => {
  const { app } = await undoKept('Respread');
  expect(await recordPayment(app)).toBe(true);
  await app.mend();
  expect(await stored(app)).toEqual(RIGHT);
});
