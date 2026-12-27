import type { Statement } from '@/db';
import { entrySeed } from '@/db/testing';
import { loanRow } from '@/db/testing/loan-fixture';
import type { LoanId } from '@/domain';
import { screen, within } from '@testing-library/react';

import { installmentLoanSeed, makeUneven } from './installment-seed';
import { openKeptApp } from './kept-app';

export type Which = 'Forgive remaining' | 'Respread';
export const BOTH: readonly Which[] = ['Forgive remaining', 'Respread'];

const paid = (amount: number): Statement[] =>
  entrySeed([loanRow('paid', 'l1' as LoanId, 'loan-payment', amount)]);
export const LEFT_CHANGED = paid(10000);
export const SETTLED = paid(100000);
export const GONE: Statement[] = [
  { sql: "DELETE FROM entries WHERE loan_id = 'l1'" },
  { sql: "DELETE FROM loans WHERE id = 'l1'" },
];

/** The page of a Loan with 1,000.00 left and uneven Installments; for a Forgive its dialog is open. */
export async function openLoan(which: Which) {
  const app = await openKeptApp('/plan/loans/l1', [...installmentLoanSeed(), makeUneven()]);
  await screen.findByRole('button', { name: 'Respread' });
  await app.settle();
  if (which === 'Forgive remaining') {
    await app.user.click(screen.getByRole('button', { name: which }));
    await within(await screen.findByRole('dialog', { name: which })).findByText(/1,000\.00/);
  }
  return {
    ...app,
    press: async () => {
      const dialog = screen.queryByRole('dialog', { name: which });
      const place = dialog === null ? screen : within(dialog);
      await app.user.click(place.getByRole('button', { name: which }));
      await app.settle();
    },
  };
}
