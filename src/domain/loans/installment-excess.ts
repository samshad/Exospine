import type { Entry } from '../entries/entry';
import {
  addToSum,
  isTooLarge,
  type RunningSum,
  totalFromSum,
  type TotalAmount,
} from '../money/total-amount';
import {
  type InstallmentChange,
  isWaitingInstallment,
  shiftLastInstallment,
  waitingOf,
} from './installment-changes';
import type { Loan } from './loan';
import { loanForgiven, loanPaid, loanRemaining, loanStarted } from './loan-amounts';
import { loanPartOf } from './loan-part';

/** The Installments of the Loan that wait, in its currency; the order of the list stays. */
const waitingRows = (loan: Loan, entries: readonly Entry[]): Entry[] =>
  entries.filter(
    (row) => row.loanId === loan.id && row.currency === loan.currency && isWaitingInstallment(row),
  );

/** How much more waits than is left, never below zero; too large when a part is. */
function excessOf(loan: Loan, entries: readonly Entry[]): TotalAmount {
  const left = loanRemaining(
    loanStarted(loan, entries),
    loanPaid(loan, entries),
    loanForgiven(loan, entries),
  );
  const waiting = waitingRows(loan, entries).reduce<RunningSum>(
    (sum, row) => addToSum(sum, loanPartOf(row)),
    0n,
  );
  const excess = totalFromSum(addToSum(waiting, left, true));
  return isTooLarge(excess) ? excess : Math.max(0, excess);
}

/**
 * What a write must take from the plan of a Loan: it may not make more wait beyond what is left
 * than did before it (#663). `before` and `after` are the Entries of the Loan around the write.
 * Only the growth goes, from the last Installments, so what was too much before stays for its own
 * repair. A total that is too large to count changes nothing.
 */
export function trimmedInstallments(
  loan: Loan,
  before: readonly Entry[],
  after: readonly Entry[],
): InstallmentChange[] {
  const was = excessOf(loan, before);
  const is = excessOf(loan, after);
  if (isTooLarge(was) || isTooLarge(is) || is <= was) return [];
  // All of the trim is extra, so amount and Loan part fall alike.
  return shiftLastInstallment(waitingOf(waitingRows(loan, after)), {
    delta: was - is,
    extra: is - was,
    payEach: loan.installmentPaymentAmount,
  });
}
