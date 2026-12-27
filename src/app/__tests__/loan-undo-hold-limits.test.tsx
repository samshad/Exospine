/**
 * The hold of a Loan payment's Undo also ends after a lost answer and when the Loan is deleted
 * meanwhile, and it never holds another Loan or an Entry without a Loan (#700).
 */
import { heldEntries } from '@/components/domain/held-entries';
import { heldLoanActions } from '@/components/domain/held-loan-actions';
import { type EntryId, HOME_BOOK_ID, type LoanId } from '@/domain';
import { entrySeed } from '@/db/testing';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { installmentLoanSeed, rentBill } from './helpers/installment-seed';
import { openKeptApp } from './helpers/kept-app';
import {
  binned,
  fillPayment,
  type KeptApp,
  NOTHING_PAID,
  paid,
  payments,
  payNow,
  press,
  undoKept,
  waits,
} from './helpers/kept-loan-undo';
import { INSTALLMENTS } from './helpers/loan-action-app';
import { editor, startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

let opened: KeptApp | undefined;
beforeEach(startClock);
// A kept save holds its Loan module-wide until the Save Tracker lets it go.
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});
const keep = (app: KeptApp) => {
  opened = app;
};

const L1 = 'l1' as LoanId;
const L2 = 'l2' as LoanId;
const holds = (id: LoanId) => heldLoanActions.holdsAny([`pay:${id}`, `more:${id}`]);
const holdsRow = (id: string) => heldEntries.holdsAny([id as EntryId]);

const SECOND = installmentLoanSeed('l2', HOME_BOOK_ID, 'j');
const RENT = entrySeed([rentBill()]);
const secondLoan = (app: KeptApp) =>
  app.query(
    `SELECT status, amount, due_on FROM entries WHERE loan_id = 'l2' AND kind = 'loan-payment'
      ORDER BY status, due_on`,
  );
const rent = (app: KeptApp) => app.query("SELECT status, due_on FROM entries WHERE id = 'rent'");
const SECOND_WAITS = [
  waits('2026-12-05'),
  waits('2027-01-05'),
  waits('2027-02-05'),
  waits('2027-03-05'),
];

it('a lost answer: the Loan is held until the Undo is found saved, then pays again', async () => {
  const app = await openKeptApp('/plan/loans/l1', INSTALLMENTS);
  keep(app);
  await payNow(app);
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  app.loseAnswer();
  await app.user.click(undo);
  await app.settle();
  expect(app.unsaved()).toBe(1);
  expect([holds(L1), holdsRow('i2')]).toEqual([true, true]);

  await app.mend();
  expect(app.unsaved()).toBe(0);
  expect(await payments(app)).toEqual(NOTHING_PAID);
  expect([holds(L1), holdsRow('i2')]).toEqual([false, false]);
  const pay = (await fillPayment(app)).getByRole('button', { name: 'Pay' });
  await app.user.click(pay);
  await app.settle();
  expect(await payments(app)).toEqual([paid, ...NOTHING_PAID.slice(1)]);
  expect(await binned(app)).toEqual([]);
});

it('the Loan deleted in another tab meanwhile: nothing comes back and nothing stays held', async () => {
  const { app, paidId } = await undoKept(payNow, keep);
  expect([holds(L1), holdsRow('i2'), holdsRow(paidId)]).toEqual([true, true, true]);
  await app.meanwhile([
    { sql: "DELETE FROM entries WHERE loan_id = 'l1'" },
    { sql: "DELETE FROM loans WHERE id = 'l1'" },
  ]);
  await app.mend();
  expect(app.unsaved()).toBe(0);
  expect(await payments(app)).toEqual([]);
  expect(await binned(app)).toEqual([]);
  expect([holds(L1), holdsRow('i2'), holdsRow(paidId)]).toEqual([false, false, false]);
});

it('an Installment that the Undo only changes is held too: its Delete waits', async () => {
  // 200.00 takes the Installment of 5 Dec away and puts its other 50.00 on the last one.
  const pay200 = async (app: KeptApp) => {
    const dialog = await fillPayment(app);
    const amount = dialog.getByLabelText('Amount');
    await app.user.clear(amount);
    await app.user.type(amount, '200');
    await app.user.click(dialog.getByRole('button', { name: 'Pay' }));
    await app.settle();
  };
  const { app } = await undoKept(pay200, keep);
  expect(await payments(app)).toEqual([
    { ...paid, amount: 20000 },
    ...NOTHING_PAID.slice(1, 3),
    waits('2027-03-05', 25000),
  ]);
  await app.go('/entries/i5');
  const row = within(await editor('Edit entry'));
  await app.user.click(row.getByRole('button', { name: 'Delete' }));
  await app.settle();
  await app.mend();
  expect(app.unsaved()).toBe(0);
  expect(await payments(app)).toEqual(NOTHING_PAID);
  expect(await binned(app)).toEqual([]);
});

it('another Loan and a bill are not held: they are paid while the Undo is kept', async () => {
  const { app } = await undoKept(payNow, keep);
  await app.meanwhile([...SECOND, ...RENT]);
  app.work();
  await app.lookAgain();
  expect([holds(L1), holds(L2), holdsRow('j2'), holdsRow('rent')]).toEqual([
    true,
    false,
    false,
    false,
  ]);
  await app.go('/entries/rent');
  const bill = within(await editor('Edit entry'));
  expect(bill.getByRole('button', { name: 'Delete' })).toBeEnabled();
  await app.user.keyboard('{Escape}');
  await app.go('/plan/loans/l2');
  await press(app, 'Record Payment');
  const dialog = within(await screen.findByRole('dialog', { name: 'Pay loan' }));
  await app.user.type(await dialog.findByLabelText('Amount'), '250');
  expect(dialog.getByRole('button', { name: 'Pay' })).toBeEnabled();
});

it('the Undo of a run over two Loans and a bill gives all of them back, and frees them', async () => {
  const app = await openKeptApp('/entries/scheduled', [...INSTALLMENTS, ...SECOND, ...RENT]);
  keep(app);
  await press(app, /Pay all due/);
  expect(await screen.findByText('Paid 3 entries.')).toBeVisible();
  await app.settle();
  expect(await rent(app)).toMatchObject([{ status: 'posted' }]);
  const undo = await screen.findByRole('button', { name: 'Undo' });
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  // Two Undos of a Loan payment, and the one of the bill, which holds its bill.
  expect(app.unsaved()).toBe(3);
  expect([holds(L1), holds(L2), holdsRow('rent')]).toEqual([true, true, true]);

  await app.mend();
  expect(app.unsaved()).toBe(0);
  expect(await payments(app)).toEqual(NOTHING_PAID);
  expect(await secondLoan(app)).toEqual(SECOND_WAITS);
  expect(await rent(app)).toEqual([{ status: 'scheduled', due_on: '2026-12-10' }]);
  expect(await binned(app)).toEqual([]);
  expect([holds(L1), holds(L2), holdsRow('rent')]).toEqual([false, false, false]);
});
