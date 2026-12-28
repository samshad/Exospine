/** The checks of a Loan's interest (plan 3.4), which `validateLoan` calls. */
import { TOO_LARGE } from '../money/total-amount';
import { editInstallmentCount, planFieldsChanged } from './installment-count';
import { largestShare } from './installment-split';
import type { Loan, LoanContext, LoanProblem, StoredPlan } from './loan';

type InterestLoan = Pick<
  Loan,
  | 'startMode'
  | 'principal'
  | 'planKind'
  | 'installmentCount'
  | 'intervalCount'
  | 'intervalUnit'
  | 'firstDueDate'
  | 'interestCategoryId'
  | 'installmentPaymentAmount'
>;

/** The save makes a new set: a new Loan, or a changed plan field or principal. */
const makesNewSet = (loan: InterestLoan, stored: StoredPlan | undefined): boolean =>
  stored?.principal !== loan.principal ||
  (stored.plan !== undefined && planFieldsChanged(stored.plan, loan));

/** Waiting rows stay through a save with no new set, and always on a Flexible Loan. */
function inUse(loan: InterestLoan, stored: StoredPlan | undefined): boolean {
  if (loan.interestCategoryId !== null || stored === undefined) return false;
  if ((stored.interestPaid ?? 0) !== 0) return true;
  const flexible = stored.planKind === 'flexible' && loan.planKind === 'flexible';
  return (stored.hasInterest ?? false) && (flexible || !makesNewSet(loan, stored));
}

/**
 * The amount paid each time is under the largest share of what is left over the payments the save
 * makes. Only asked when it makes some: an archived Loan makes none.
 */
function belowShare(loan: InterestLoan, { floor, stored }: LoanContext): boolean {
  const payEach = loan.installmentPaymentAmount;
  if (payEach === null || loan.planKind !== 'installments') return false;
  if ((stored?.restores ?? null) !== null || !makesNewSet(loan, stored)) return false;
  if (floor === TOO_LARGE) return false;
  const left = BigInt(loan.principal) - floor;
  if (left <= 0n) return false;
  const count = stored ? editInstallmentCount(stored, loan, left) : loan.installmentCount;
  if (count === null || !Number.isInteger(count) || count < 1) return false;
  const share = largestShare(left, count);
  return share !== null && BigInt(payEach) < share;
}

export function loanInterestProblems(loan: InterestLoan, ctx: LoanContext): LoanProblem[] {
  const { interestCategoryId, installmentPaymentAmount: payEach } = loan;
  const problems: LoanProblem[] = [];
  const onNoAccount =
    loan.startMode === 'none' && (interestCategoryId !== null || payEach !== null);
  if (onNoAccount || (loan.planKind === 'flexible' && payEach !== null)) {
    problems.push('interest-not-allowed');
  }
  if (payEach !== null && interestCategoryId === null) problems.push('interest-category-required');
  if (inUse(loan, ctx.stored)) problems.push('interest-category-in-use');
  if (belowShare(loan, ctx)) problems.push('payment-below-share');
  return problems;
}
