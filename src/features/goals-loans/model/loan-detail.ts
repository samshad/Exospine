import {
  addTotalAmounts,
  clampedMinorUnits,
  isTooLarge,
  loanActionsOffered,
  type LoanHeroShows,
  type LoanDirection,
  loanPartOf,
  moneyOf,
  negateTotal,
  ratioOf,
  sumTotals,
  type TotalAmount,
  type WaitingInstallment,
} from '@/domain';

import {
  BALANCE_LEFT_TEXT,
  COLLECTED_TEXT,
  INTEREST_AND_FEES_TEXT,
  ORIGINAL_LOAN_TEXT,
  PAID_TEXT,
} from './loan-text';

/** What the Loan page needs of a Loan with its amounts (the db's `LoanWithAmounts` fits). */
export interface LoanDetailInput {
  readonly loan: {
    readonly direction: LoanDirection;
    readonly planKind: 'installments' | 'flexible';
    readonly isArchived: boolean;
  };
  readonly started: TotalAmount;
  readonly paid: TotalAmount;
  readonly remaining: TotalAmount;
  /** The interest of the Posted payments, which `paid` leaves out. */
  readonly interestPaid: TotalAmount;
  readonly settled: boolean;
}

export interface LoanMetric {
  readonly key: 'total' | 'left' | 'original' | 'interest';
  readonly label: string;
  readonly value: TotalAmount;
}

export interface LoanDetailBody {
  readonly hero: {
    readonly label: string;
    readonly lead: TotalAmount;
    /** What a tap on the headline switches to. */
    readonly toggleTo: LoanHeroShows;
  };
  /** Whole percent of the original loan that is paid or forgiven; null when too large. */
  readonly ratio: number | null;
  readonly metrics: readonly LoanMetric[];
  readonly left: TotalAmount;
  readonly original: TotalAmount;
}

/** "Collected" on a Lent Loan, "Paid" on a Borrowed one. */
export const totalLabel = (direction: LoanDirection): string =>
  direction === 'lent' ? COLLECTED_TEXT : PAID_TEXT;

/** The hero, percent and metric row of a Loan (stories 77, 78). */
export function loanDetailBody(input: LoanDetailInput, shows: LoanHeroShows): LoanDetailBody {
  const { started, paid, remaining, interestPaid } = input;
  const label = totalLabel(input.loan.direction);
  const showLeft = shows === 'left';
  const done: TotalAmount =
    isTooLarge(started) || isTooLarge(remaining) ? started : started - remaining;
  // A fourth figure only once interest or fees were paid.
  const interest: readonly LoanMetric[] =
    isTooLarge(interestPaid) || interestPaid > 0
      ? [{ key: 'interest', label: INTEREST_AND_FEES_TEXT, value: interestPaid }]
      : [];
  return {
    hero: {
      label: showLeft ? BALANCE_LEFT_TEXT : label,
      lead: showLeft ? remaining : paid,
      toggleTo: showLeft ? 'total' : 'left',
    },
    ratio: isTooLarge(started) ? null : ratioOf({ amount: clampedMinorUnits(started) }, done),
    left: remaining,
    original: started,
    metrics: [
      { key: 'total', label, value: paid },
      { key: 'left', label: BALANCE_LEFT_TEXT, value: remaining },
      { key: 'original', label: ORIGINAL_LOAN_TEXT, value: started },
      ...interest,
    ],
  };
}

/** The ran-out banner shows on an open Installments Loan with money left and nothing waiting (story 79). */
export function ranOut(input: LoanDetailInput, waitingCount: number): boolean {
  return loanActionsOffered(input.loan, input.settled).respread && waitingCount === 0;
}

/** What the waiting Installments pay back of the Loan, without their interest. */
export function waitingSum(rows: readonly WaitingInstallment[]): TotalAmount {
  return sumTotals(rows.map((row) => loanPartOf(moneyOf(row))));
}

/**
 * The part of Balance Left that no waiting Installment plans, on a Loan that offers "Respread" and
 * has some waiting (#700); null for none, or one too large to count.
 */
export function undatedLeft(
  input: LoanDetailInput,
  waitingCount: number,
  waiting: TotalAmount,
): TotalAmount | null {
  if (!loanActionsOffered(input.loan, input.settled).respread || waitingCount === 0) return null;
  const left = addTotalAmounts(input.remaining, negateTotal(waiting));
  return !isTooLarge(left) && left > 0 ? left : null;
}
