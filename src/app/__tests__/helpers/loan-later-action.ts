/** A later action on a Loan after a payment of 100.00, then the sums of what waits (#700). */
import { screen, within } from '@testing-library/react';

import { openKeptApp } from './kept-app';
import { INSTALLMENTS } from './loan-action-app';

/** 1,000.00 in four Installments of 250.00: three paid, the last one waits. */
const ONE_LEFT = [
  ...INSTALLMENTS.slice(0, -1),
  {
    sql: `UPDATE entries SET status = 'posted', due_on = NULL, schedule_kind = NULL
      WHERE id IN ('i2', 'i3', 'i4')`,
  },
];

export type App = Awaited<ReturnType<typeof openKeptApp>>;

export async function inDialog(
  app: App,
  opens: string,
  title: string,
  submit: string,
  amount?: string,
) {
  const [button] = await screen.findAllByRole('button', { name: opens });
  if (button !== undefined) await app.user.click(button);
  const dialog = within(await screen.findByRole('dialog', { name: title }));
  if (amount !== undefined) await app.user.type(await dialog.findByLabelText('Amount'), amount);
  await app.user.click(dialog.getByRole('button', { name: submit }));
  await app.settle();
}

export const record = (app: App, amount: string) =>
  inDialog(app, 'Record Payment', 'Pay loan', 'Pay', amount);

export const forgive = (app: App) =>
  inDialog(app, 'Forgive remaining', 'Forgive remaining', 'Forgive remaining');

export async function respread(app: App) {
  await app.user.click(screen.getByRole('button', { name: 'Respread' }));
  await app.settle();
}

/** The Loan's page after Record Payment 100.00 (its toast is still there). */
export async function paidHundred() {
  const app = await openKeptApp('/plan/loans/l1', ONE_LEFT);
  await screen.findByRole('button', { name: 'Record Payment' });
  await app.settle();
  await record(app, '100');
  return app;
}

export const waitingRows = (app: App) =>
  app.query("SELECT amount, due_on FROM entries WHERE loan_id = 'l1' AND status = 'scheduled'");

/** What waits, and what is left to pay, in cents. */
export async function sums(app: App) {
  const [row] = await app.query<{ waiting: number; left: number }>(
    `SELECT
      COALESCE(SUM(CASE WHEN status = 'scheduled' THEN amount END), 0) AS waiting,
      SUM(CASE WHEN kind = 'loan-principal' THEN amount
               WHEN status = 'posted' THEN -amount ELSE 0 END) AS left
      FROM entries WHERE loan_id = 'l1'`,
  );
  return row ?? { waiting: -1, left: -1 };
}
