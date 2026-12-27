/** Pay all due and the kept Undo of a payment, or of the whole run (#700). */
import type { Statement } from '@/db';
import { HOME_BOOK_ID } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { installmentLoanSeed } from './helpers/installment-seed';
import { openKeptApp } from './helpers/kept-app';
import { INSTALLMENTS } from './helpers/loan-action-app';
import { startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
type App = Awaited<ReturnType<typeof openKeptApp>>;

let opened: App | undefined;
beforeEach(startClock);
// A kept save holds its Loan module-wide until the Save Tracker lets it go.
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const dueOn = (id: string, day: string) => ({
  sql: `UPDATE entries SET occurred_on = '${day}', due_on = '${day}' WHERE id = '${id}'`,
});
const TWO = [dueOn('i3', '2026-12-08')];
const THREE = [...TWO, dueOn('i4', '2026-12-10')];

async function open(more: readonly Statement[]) {
  opened = await openKeptApp('/entries/scheduled', [...INSTALLMENTS, ...more]);
  await screen.findByRole('button', { name: /Pay all due/ });
  return opened;
}

/** Presses Pay all due: the button names no count, and no dialog asks. */
async function payAll(app: App) {
  const button = screen.getByRole('button', { name: /Pay all due/ });
  expect(button.textContent).toBe('Pay all due');
  await app.user.click(button);
  for (let n = 0; n < 5; n += 1) await app.settle();
  expect(screen.queryByRole('dialog')).toBeNull();
}

const stored = (app: App) =>
  app.query(
    `SELECT status, amount, due_on FROM entries WHERE loan_id = 'l1' AND kind = 'loan-payment'
      ORDER BY status, due_on`,
  );
const paid = { status: 'posted', amount: 25000, due_on: null };
const waits = (due_on: string, amount = 25000) => ({ status: 'scheduled', amount, due_on });
const LAST = waits('2027-03-05', 20000);
const TWO_PAID = [paid, paid, waits('2027-02-05'), LAST];
const ONE_PAID = [paid, waits('2026-12-08'), waits('2027-02-05'), LAST];
const ALL_DUE_PAID = [paid, paid, paid, LAST];

it('control: two Installments of one Loan due, Pay all due pays both', async () => {
  const app = await open(TWO);
  await payAll(app);
  expect(await screen.findByText('Paid 2 entries.')).toBeVisible();
  expect(await stored(app)).toEqual(TWO_PAID);
});

it('control: storage refuses, no Undo: one payment is kept and the run stops', async () => {
  const app = await open(TWO);
  app.refuse();
  await payAll(app);
  expect(app.unsaved()).toBe(1);
  await app.mend();
  expect(await stored(app)).toEqual(ONE_PAID);
});

/** Pay now on the oldest of three due ones; returns the app with its Undo offered. */
async function payNowFirst() {
  const app = await open(THREE);
  const [payNow] = await screen.findAllByRole('button', { name: 'Pay now' });
  if (payNow !== undefined) await app.user.click(payNow);
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  return { app, undo };
}

it('Pay now without an Undo: Pay all due pays both that are left', async () => {
  const { app } = await payNowFirst();
  await payAll(app);
  expect(await stored(app)).toEqual(ALL_DUE_PAID);
});

it('an Undo saved at once: Pay all due pays all three due', async () => {
  const { app, undo } = await payNowFirst();
  await app.user.click(undo);
  await app.settle();
  await payAll(app);
  expect(await stored(app)).toEqual(ALL_DUE_PAID);
});

/** The Undo landed and Pay all due paid nothing for the held Loan. */
const ALL_WAIT = [
  waits('2026-12-05'),
  waits('2026-12-08'),
  waits('2026-12-10'),
  waits('2027-03-05', 20000),
];

/** Once the hold has ended, Pay all due pays the Loan again. */
async function paysAllAfter(app: App) {
  await app.mend();
  expect(app.unsaved()).toBe(0);
  expect(await stored(app)).toEqual(ALL_WAIT);
  await payAll(app);
  expect(await screen.findByText('Paid 3 entries.')).toBeVisible();
  expect(await stored(app)).toEqual(ALL_DUE_PAID);
}

it('an Undo kept, storage still refusing: Pay all due leaves the Loan out, then pays it', async () => {
  const { app, undo } = await payNowFirst();
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  await payAll(app);
  expect(app.unsaved()).toBe(1);
  await paysAllAfter(app);
});

it('an Undo kept, storage working again: the Loan is left out until the Undo lands', async () => {
  const { app, undo } = await payNowFirst();
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  app.work();
  await payAll(app);
  expect(app.unsaved()).toBe(1);
  await paysAllAfter(app);
});

/** Opens Record payment on the Loan's page and gives its Pay button. */
async function payButton(app: App, loanId: string) {
  await app.go(`/plan/loans/${loanId}`);
  await app.user.click(await screen.findByRole('button', { name: 'Record Payment' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Pay loan' }));
  const amount = await dialog.findByLabelText('Amount');
  await app.user.clear(amount);
  await app.user.type(amount, '250');
  await app.settle();
  return dialog.getByRole('button', { name: 'Pay' });
}

const storedOf = (app: App, loanId: string) =>
  app.query(
    `SELECT status, amount, due_on FROM entries WHERE loan_id = '${loanId}'
      AND kind = 'loan-payment' ORDER BY status, due_on`,
  );
const monthly = (last: number) => [
  waits('2026-12-05'),
  waits('2027-01-05'),
  waits('2027-02-05'),
  waits('2027-03-05', last),
];

it('the Undo of a run over two Loans holds both from the press, not one at a time', async () => {
  const app = await open(installmentLoanSeed('l2', HOME_BOOK_ID, 'j'));
  await payAll(app);
  const undo = await screen.findByRole('button', { name: 'Undo' });
  // The Undo of one Loan is on its way; that of the other is not written yet.
  const fail = app.holdThenFail();
  await app.user.click(undo);
  await app.settle();
  for (const loanId of ['l1', 'l2']) {
    expect(await payButton(app, loanId)).toBeDisabled();
    await app.user.keyboard('{Escape}');
    await app.settle();
  }
  fail();
  await app.settle();
  expect(app.unsaved()).toBe(2);
  for (const loanId of ['l1', 'l2']) {
    expect(await payButton(app, loanId)).toBeDisabled();
    await app.user.keyboard('{Escape}');
    await app.settle();
  }
  await app.mend();
  expect(app.unsaved()).toBe(0);
  expect(await storedOf(app, 'l1')).toEqual(monthly(20000));
  expect(await storedOf(app, 'l2')).toEqual(monthly(25000));
  expect(await payButton(app, 'l1')).toBeEnabled();
});
