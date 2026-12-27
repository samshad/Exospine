/** A payment of the Loan of `INSTALLMENTS`, then its Undo while storage refuses (#700). */
import { screen, within } from '@testing-library/react';
import { expect } from 'vitest';

import { openKeptApp } from './kept-app';
import { INSTALLMENTS } from './loan-action-app';

export type KeptApp = Awaited<ReturnType<typeof openKeptApp>>;
export type Pay = (app: KeptApp) => Promise<void>;

export const press = async (app: KeptApp, name: string | RegExp) => {
  const [button] = await screen.findAllByRole('button', { name });
  if (button !== undefined) await app.user.click(button);
};

/** "Pay loan" with 250.00 typed; gives its dialog, not yet submitted. */
export async function fillPayment(app: KeptApp) {
  await app.go('/plan/loans/l1');
  await press(app, 'Record Payment');
  const dialog = within(await screen.findByRole('dialog', { name: 'Pay loan' }));
  const amount = await dialog.findByLabelText('Amount');
  await app.user.clear(amount);
  await app.user.type(amount, '250');
  await app.settle();
  return dialog;
}

export async function recordPayment(app: KeptApp) {
  const dialog = await fillPayment(app);
  await app.user.click(dialog.getByRole('button', { name: 'Pay' }));
  await app.settle();
}

export async function payNow(app: KeptApp) {
  await app.go('/entries/scheduled');
  await press(app, 'Pay now');
}

/** Paid by `pay`, then Undo while storage refuses. */
export async function undoKept(pay: Pay, opened: (app: KeptApp) => void) {
  const app = await openKeptApp('/plan/loans/l1', INSTALLMENTS);
  opened(app);
  await screen.findByRole('button', { name: 'Record Payment' });
  await app.settle();
  await pay(app);
  const undo = await screen.findByRole('button', { name: 'Undo' });
  await app.settle();
  const [paid] = await app.query<{ id: string }>(
    "SELECT id FROM entries WHERE loan_id = 'l1' AND kind = 'loan-payment' AND status = 'posted'",
  );
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  expect(app.unsaved()).toBe(1);
  return { app, paidId: paid?.id ?? '' };
}

/** The Loan's payments: paid ones, then waiting ones by date. */
export const payments = (app: KeptApp) =>
  app.query(
    `SELECT status, amount, due_on FROM entries WHERE loan_id = 'l1' AND kind = 'loan-payment'
      ORDER BY status, due_on`,
  );
export const paid = { status: 'posted', amount: 25000, due_on: null };
export const waits = (due_on: string, amount = 25000) => ({ status: 'scheduled', amount, due_on });
export const NOTHING_PAID = [
  waits('2026-12-05'),
  waits('2027-01-05'),
  waits('2027-02-05'),
  waits('2027-03-05', 20000),
];
export const binned = (app: KeptApp) => app.query('SELECT item_id FROM recently_deleted');
