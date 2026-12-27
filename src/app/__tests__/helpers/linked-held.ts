import type { Statement } from '@/db';
import { screen, within } from '@testing-library/react';
import { expect } from 'vitest';

import { installmentLoanSeed } from './installment-seed';
import { openKeptApp } from './kept-app';
import { button, inEditor, type KeptApp, typeAmount } from './kept-editor';

/** The payments of a Loan as they are stored, one line each. */
export const loanPayments = async (app: KeptApp, loan = 'l1') =>
  (
    await app.query<{ status: string; amount: number; occurred_on: string }>(
      `SELECT status, amount, occurred_on FROM entries WHERE loan_id = '${loan}'
       AND kind = 'loan-payment' ORDER BY status, occurred_on`,
    )
  ).map((row) => `${row.status} ${String(row.amount)} ${row.occurred_on}`);

/** The car Loan of `installmentLoanSeed`, open on the Entries page. */
export async function openLoanApp(more: readonly Statement[] = []) {
  const app = await openKeptApp('/entries', [...installmentLoanSeed(), ...more]);
  await screen.findByRole('navigation', { name: 'Workspaces' });
  return app;
}

/** December's 250.00 is kept by the Save Tracker: storage refuses from here on. */
export async function keepPayAll(app: KeptApp) {
  await app.go('/entries/scheduled');
  await app.settle();
  const payAll = await screen.findByRole('button', { name: /^Pay all due/ });
  app.refuse();
  await app.user.click(payAll);
  await app.settle();
  expect(app.unsaved()).toBe(1);
}

export async function pickLoan(app: KeptApp, name: string) {
  await app.user.click(await inEditor().findByRole('combobox', { name: 'Loan' }));
  await app.user.click(await screen.findByRole('option', { name }));
  await app.settle();
}

/** A new 250.00 Entry, linked to `loan`, filled in but not saved. */
export async function fillLinked(app: KeptApp, loan = 'Car loan') {
  await app.go('/entries/new');
  await within(await screen.findByRole('dialog', { name: 'New entry' })).findByLabelText('Amount');
  await app.settle();
  await typeAmount(app, '250');
  await app.user.click(button('Groceries'));
  await pickLoan(app, loan);
}
