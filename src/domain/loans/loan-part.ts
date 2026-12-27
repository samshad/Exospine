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

/**
 * The money of a payment above the plan that went to the Loan (plan 3.3): never more than the Loan
 * part grew, so a late fee inside a payment is none. `planned` is null: no Installment is paid.
 */
export function extraPaid(paid: LoanMoney, planned: LoanMoney | null): number {
  const amount = paid.amount - (planned?.amount ?? 0);
  const part = loanPartOf(paid) - (planned === null ? 0 : loanPartOf(planned));
  return Math.max(0, Math.min(amount, part));
}

/**
 * The same for an edited row (plan 3.4): how far the money above `payEach` and the Loan part both
 * moved, with its sign. `stored` null: a row that comes back, which paid no Installment.
 */
export function extraEdited(
  stored: LoanMoney | null,
  next: LoanMoney & Pick<Entry, 'kind'>,
  payEach: MinorUnits | null,
): number {
  if (payEach === null) return 0;
  if (stored === null) return extraPaid(next, null);
  const above = (row: LoanMoney) => Math.max(0, row.amount - payEach);
  // A Forgiveness row paid no Installment, so all of its change is above the plan.
  const change =
    next.kind === 'loan-forgiveness' ? next.amount - stored.amount : above(next) - above(stored);
  const part = loanPartOf(next) - loanPartOf(stored);
  if (change === 0 || part === 0 || change > 0 !== part > 0) return 0;
  return Math.abs(change) < Math.abs(part) ? change : part;
}
