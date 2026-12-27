import type { Entry } from '../entries/entry';
import type { MinorUnits } from '../money/money';

/** The money of a loan row: the full amount, and the interest inside it. */
export type LoanMoney = Pick<Entry, 'amount' | 'loanInterestAmount'>;

/** The Loan part of a row: what pays back the Loan, the amount less the interest. */
export const loanPartOf = (row: LoanMoney): number => row.amount - (row.loanInterestAmount ?? 0);

/** An Installment as `loanPartOf` takes it. */
export const moneyOf = (row: {
  readonly amount: MinorUnits;
  readonly interest: MinorUnits | null;
}): LoanMoney => ({ amount: row.amount, loanInterestAmount: row.interest });

/** The interest that leaves `remaining` as the Loan part of `amount`; null when none is above it. */
export const interestToFit = (amount: number, remaining: number): number | null =>
  amount > remaining ? amount - remaining : null;
