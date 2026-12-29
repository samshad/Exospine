/** A Loan whose start row is deleted in its editor, with its Loan form open. */
import { type BoundFunctions, type queries, screen, within } from '@testing-library/react';

import { openKeptApp } from './kept-app';
import { carLoan, START_GONE_TEXT } from './loan-start-gone';

type Queries = BoundFunctions<typeof queries>;

/** The Loan amount the form shows, typed in a field or read-only. */
export const shownAmount = (form: Queries) =>
  form.queryByLabelText<HTMLInputElement>('Loan amount')?.value ??
  form.getByTestId('loan-amount-readonly').textContent;

/** How locked the amount and the Start date are. Needs "More options" open. */
export const lockOf = (form: Queries) => ({
  amountField: form.queryByLabelText('Loan amount'),
  amount: form.queryByTestId('loan-amount-readonly')?.textContent ?? null,
  dateDisabled: [
    ...form.getByRole('group', { name: 'Start date' }).querySelectorAll('button, input'),
  ].every((control) => control.matches(':disabled')),
  reasons: form.queryAllByText(START_GONE_TEXT).length,
});

export const lockedAt = (amount: string) => ({
  amountField: null,
  amount,
  dateDisabled: true,
  reasons: 2,
});

/** Deletes the start row in its editor, then opens the Loan form with "More options" unfolded. */
export async function formWithoutStart() {
  const app = await openKeptApp('/entries/start', carLoan());
  const { user, settle } = app;
  const editor = await screen.findByRole('dialog', { name: 'Edit entry' });
  await user.click(await within(editor).findByRole('button', { name: 'Delete' }));
  await settle();
  await app.go('/plan/loans/l1/edit');
  const form = await screen.findByRole('dialog', { name: 'Edit loan' });
  await within(form).findByDisplayValue('Car loan');
  await settle();
  await user.click(within(form).getByRole('button', { name: 'More options' }));
  const startDate = within(form).getByRole('group', { name: 'Start date' });
  return {
    app,
    lock: () => lockOf(within(form)),
    shown: () => ({
      amount: shownAmount(within(form)),
      onMarch1: startDate.textContent.includes('Mar 1, 2026'),
    }),
    type: async (label: string, value: string) => {
      const field = within(form).getByLabelText(label);
      await user.clear(field);
      await user.type(field, value);
    },
    /** Saves, and reads the Loan's own Principal and its Principal rows. */
    save: async () => {
      await user.click(within(form).getByRole('button', { name: /^Save$/ }));
      await settle();
      const loans = await app.query<{ principal: number }>(
        `SELECT principal FROM loans WHERE id = 'l1'`,
      );
      const rows = await app.query<{ id: string; amount: number; occurred_on: string }>(
        `SELECT id, amount, occurred_on FROM entries
         WHERE loan_id = 'l1' AND kind = 'loan-principal' ORDER BY occurred_on`,
      );
      return {
        principal: loans[0]?.principal,
        rows: rows.map((r) => [r.id, r.amount, r.occurred_on]),
      };
    },
  };
}
