import { entrySeed, loanRow, loanStatement, testLoan } from '@/db/testing';
import type { Statement } from '@/db';
import type { CategoryId, LoanDirection, LoanId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

import { installmentLoanSeed, makeUneven } from './installment-seed';
import { openKeptApp } from './kept-app';

/** The Loan amount dialogs: the button on the page, the dialog, its Save. `lend` is for a Lent Loan. */
export const DIALOGS = {
  pay: { opens: 'Record Payment', title: 'Pay loan', submit: 'Pay' },
  more: { opens: 'Borrow more', title: 'Borrow more', submit: 'Borrow more' },
  lend: { opens: 'Lend more', title: 'Lend more', submit: 'Lend more' },
} as const;
export type LoanDialog = keyof typeof DIALOGS;

/** A Flexible Loan of 1,000.00. */
const flexibleSeed = (id: string, direction: LoanDirection = 'borrowed'): Statement[] => [
  loanStatement(
    testLoan({
      id: id as LoanId,
      name: `Loan ${id}`,
      direction,
      countedCategoryId: 'cat-transport' as CategoryId,
    }),
  ),
  ...entrySeed([loanRow(`${id}-p`, id as LoanId, 'loan-principal', 100000)]),
];

export const FLEXIBLE = [...flexibleSeed('l1'), ...flexibleSeed('l2')];
export const LENT = flexibleSeed('l1', 'lent');
/** Four Installments: 250.00 three times, then 200.00. */
export const INSTALLMENTS = [...installmentLoanSeed(), makeUneven()];

/** The page of Loan `l1` of `seed`, with what a person does there. */
export async function openLoanPage(seed: readonly Statement[]) {
  const app = await openKeptApp('/plan/loans/l1', seed);
  await screen.findByRole('button', { name: 'Record Payment' });
  await app.settle();
  const inDialog = (which: LoanDialog) =>
    within(screen.getByRole('dialog', { name: DIALOGS[which].title }));
  const submit = (which: LoanDialog) =>
    inDialog(which).getByRole('button', { name: DIALOGS[which].submit });
  const amount = (which: LoanDialog) => inDialog(which).getByLabelText('Amount');
  const type = async (which: LoanDialog, text: string) => {
    await app.user.clear(amount(which));
    await app.user.type(amount(which), text);
  };
  return {
    ...app,
    inDialog,
    submit,
    amount,
    type,
    /** Opens the dialog and types `text` as its amount. */
    fill: async (which: LoanDialog, text: string) => {
      const { opens, title } = DIALOGS[which];
      await app.user.click(await screen.findByRole('button', { name: opens }));
      await within(await screen.findByRole('dialog', { name: title })).findByLabelText('Amount');
      await type(which, text);
    },
    press: async (which: LoanDialog) => {
      await app.user.click(submit(which));
      await app.settle();
    },
    cancel: async () => {
      await app.user.click(screen.getByRole('button', { name: 'Cancel' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
    },
    /** The amounts stored for a Loan, smallest first: its payments, or its Principal rows. */
    stored: async (which: LoanDialog, loanId = 'l1') => {
      const kind = which === 'pay' ? 'loan-payment' : 'loan-principal';
      const rows = await app.query<{ amount: number }>(
        `SELECT amount FROM entries WHERE loan_id = '${loanId}' AND kind = '${kind}'
          AND status <> 'scheduled' ORDER BY amount`,
      );
      return rows.map((row) => row.amount);
    },
  };
}
