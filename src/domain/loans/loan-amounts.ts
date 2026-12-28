import type { Entry } from '../entries/entry';
import {
  addToSum,
  isTooLarge,
  totalFromSum,
  TOO_LARGE,
  type RunningSum,
  type TotalAmount,
} from '../money/total-amount';
import type { Loan } from './loan';
import { loanPartOf } from './loan-part';

/** The Entry facts the Loan amounts need. */
export type LoanEntry = Pick<
  Entry,
  'loanId' | 'kind' | 'status' | 'currency' | 'amount' | 'loanInterestAmount'
>;

function sumKind(
  loan: Pick<Loan, 'id' | 'currency'>,
  entries: readonly LoanEntry[],
  kind: LoanEntry['kind'],
): { sum: TotalAmount; rows: number } {
  let sum: RunningSum = 0n;
  let rows = 0;
  for (const entry of entries) {
    if (entry.loanId !== loan.id || entry.kind !== kind) continue;
    if (entry.status !== 'posted' || entry.currency !== loan.currency) continue;
    sum = addToSum(sum, kind === 'loan-payment' ? loanPartOf(entry) : entry.amount);
    rows += 1;
  }
  return { sum: totalFromSum(sum), rows };
}

/** Started (02 §4.8.5): the Posted Principal rows in the Loan's currency, else the Principal. */
export function loanStarted(loan: Loan, entries: readonly LoanEntry[]): TotalAmount {
  const { sum, rows } = sumKind(loan, entries, 'loan-principal');
  return rows === 0 ? loan.principal : sum;
}

/** Paid: the Loan parts of the Posted loan payments in the Loan's currency, no waiting ones. */
export function loanPaid(loan: Pick<Loan, 'id' | 'currency'>, entries: readonly LoanEntry[]) {
  return sumKind(loan, entries, 'loan-payment').sum;
}

/** Payments made: how many Posted loan payments in the Loan's currency (the rows `loanPaid` sums). */
export function loanPaymentsMade(
  loan: Pick<Loan, 'id' | 'currency'>,
  entries: readonly LoanEntry[],
): number {
  return sumKind(loan, entries, 'loan-payment').rows;
}

/** Forgiven: the Posted forgiveness rows in the Loan's currency. */
export function loanForgiven(loan: Pick<Loan, 'id' | 'currency'>, entries: readonly LoanEntry[]) {
  return sumKind(loan, entries, 'loan-forgiveness').sum;
}

/** Started minus Paid minus Forgiven, never below zero; too large when any part is. */
export function loanRemaining(
  started: TotalAmount,
  paid: TotalAmount,
  forgiven: TotalAmount,
): TotalAmount {
  if (isTooLarge(started) || isTooLarge(paid) || isTooLarge(forgiven)) return TOO_LARGE;
  return Math.max(0, started - paid - forgiven);
}

/** Settled when nothing is left; a too-large Remaining is not read as settled. */
export function isSettled(remaining: TotalAmount): boolean {
  return remaining === 0;
}

/** What the Loan page headline shows: what is left, or what was collected or paid (the per-device preference). */
export type LoanHeroShows = 'left' | 'total';

/** Which actions a Loan offers (story 85, 02 §4.8): the one place the Loan page and its hooks read. */
export interface LoanActionsOffered {
  /** Record Payment: an open Loan. */
  readonly pay: boolean;
  /** Forgive remaining: an open Loan. */
  readonly forgive: boolean;
  /** Lend or borrow more: a Flexible Loan that is not archived. */
  readonly more: boolean;
  /** Respread, and the ran-out banner: an open Installments Loan. */
  readonly respread: boolean;
  /** Archive: a Loan that is not archived. Restore is not asked here: it is always offered. */
  readonly archive: boolean;
}

/**
 * `settled`: nothing is left. An open Loan is neither archived nor settled. `doubled`: two sets of
 * Installments wait (`loanFault`); until one is gone, Archive and Respread would keep the wrong sum.
 */
export function loanActionsOffered(
  loan: Pick<Loan, 'planKind' | 'isArchived'>,
  settled: boolean,
  doubled = false,
): LoanActionsOffered {
  const open = !loan.isArchived && !settled;
  return {
    pay: open,
    forgive: open,
    more: !loan.isArchived && loan.planKind === 'flexible',
    respread: open && loan.planKind === 'installments' && !doubled,
    archive: !loan.isArchived && !doubled,
  };
}
