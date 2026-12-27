/** A kept Undo of a payment of the Loan of `INSTALLMENTS`, then "Pay now" in Scheduled (#700). */
import { screen, within } from '@testing-library/react';
import { expect } from 'vitest';

import { openKeptApp } from './kept-app';
import { INSTALLMENTS } from './loan-action-app';
import { type App, record, respread, sums } from './loan-later-action';
import { editor } from './schedule-app';

export type Opened = (app: App) => void;
/** (i) storage still refuses at the press; (ii) it works, but the Undo is not tried again yet. */
export type Moment = 'i' | 'ii';

export async function openLoan(opened: Opened, seed = INSTALLMENTS) {
  const app = await openKeptApp('/plan/loans/l1', seed);
  opened(app);
  await screen.findByRole('button', { name: 'Record Payment' });
  await app.settle();
  return app;
}

/** Deletes waiting Installments as a person does: in the editor of each. */
export async function deleteRows(app: App, ...ids: string[]) {
  for (const id of ids) {
    await app.go(`/entries/${id}`);
    const dialog = within(await editor('Edit entry'));
    await app.settle();
    await app.user.click(dialog.getByRole('button', { name: 'Delete' }));
    await app.settle();
  }
  await app.go('/plan/loans/l1');
  await screen.findByRole('button', { name: 'Record Payment' });
  await app.settle();
}

/** Records `amount` and gives the Undo button of that payment. */
export async function payThenUndoButton(app: App, amount: string) {
  await record(app, amount);
  const toast = (await screen.findByText('Payment recorded')).closest('li');
  if (toast === null) throw new Error('No toast of the payment');
  return within(toast).getByRole('button', { name: 'Undo' });
}

export async function keep(app: App, undo: HTMLElement) {
  app.refuse();
  await app.user.click(undo);
  await app.settle();
  expect(app.unsaved()).toBe(1);
}

/** Presses "Pay now" on the waiting row at `index`, soonest first, of `of` rows. */
export async function payNowAt(app: App, moment: Moment, index: number, of: number) {
  if (moment === 'ii') app.work();
  await app.go('/entries/scheduled');
  const buttons = await screen.findAllByRole('button', { name: 'Pay now' });
  expect(buttons).toHaveLength(of);
  const button = buttons[index];
  if (button !== undefined) await app.user.click(button);
  await app.settle();
}

export async function mend(app: App) {
  await app.mend();
  await app.settle();
}

export const toasts = () =>
  [...document.querySelectorAll('[data-sonner-toast]')].map((toast) => toast.textContent);

export async function stored(app: App) {
  return {
    payments: await app.query(
      `SELECT status, amount, due_on FROM entries WHERE loan_id = 'l1' AND kind = 'loan-payment'
        ORDER BY status, due_on, amount`,
    ),
    ...(await sums(app)),
    binned: await app.query(
      'SELECT item_id, amount_minor, entry_date FROM recently_deleted ORDER BY entry_date',
    ),
    unsaved: app.unsaved(),
  };
}

/** Delete three, pay 100.00 of the last, Respread: three rows of 300.00; the Undo gets button. */
export async function respreadThree(opened: Opened) {
  const app = await openLoan(opened);
  await deleteRows(app, 'i2', 'i3', 'i4');
  const undo = await payThenUndoButton(app, '100');
  await respread(app);
  return { app, undo };
}
