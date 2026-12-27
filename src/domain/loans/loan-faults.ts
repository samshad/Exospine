import { civilDateParts, compareCivilDates, type CivilDate } from '../dates/civil-date';
import type { UtcMillis } from '../dates/instant';
import { periodOf } from '../dates/period';
import type { Entry } from '../entries/entry';
import {
  addToSum,
  isTooLarge,
  type RunningSum,
  totalFromSum,
  type TotalAmount,
} from '../money/total-amount';
import { occurrenceOn, SERIES_PERIOD_CAP } from '../schedule/recurrence';
import { dueDateOf } from '../schedule/waiting-window';
import { isWaitingInstallment } from './installment-changes';
import type { Loan } from './loan';
import {
  loanForgiven,
  loanPaid,
  loanPaymentsMade,
  loanRemaining,
  loanStarted,
} from './loan-amounts';
import { loanInterval } from './loan-edit-plan';
import { type MoneySide, paymentSide, sameMoneySide } from './loan-fit';
import { loanPartOf } from './loan-part';

/** Waiting Installments with one `createdAt`: they were written as one payment plan. */
export interface InstallmentSet {
  readonly createdAt: UtcMillis;
  /** Soonest due first. */
  readonly rows: readonly Entry[];
  readonly total: TotalAmount;
  /** The due dates follow the Loan's interval, so a later edit spreads this set the same way. */
  readonly fitsInterval: boolean;
}

/** More waits on the Loan than is left, in more than one set. */
export interface DoubledLoan {
  readonly kind: 'doubled';
  /** The Loan parts of every waiting Installment. */
  readonly waiting: TotalAmount;
  readonly left: TotalAmount;
  readonly made: number;
  /** Oldest set first. */
  readonly sets: readonly InstallmentSet[];
  /**
   * One of the sets can be removed: there are two, of two or more rows each, at least one adds up
   * to what is left, and the dates of each that does fit. `doubledChoice` says which one stays.
   */
  readonly canRemoveSet: boolean;
}

/** Posted payments in another currency than the Loan's, or on the wrong side. */
export interface MixedLoan {
  readonly kind: 'mixed';
  readonly payments: readonly Entry[];
}

export type LoanFault = DoubledLoan | MixedLoan;

type LoanSide = Pick<Loan, 'currency' | 'direction'>;

const matchesLoan = (loan: LoanSide, row: MoneySide): boolean =>
  sameMoneySide(row, paymentSide(loan));

/** The sum of the Loan parts. */
const totalOf = (rows: readonly Entry[]): TotalAmount =>
  totalFromSum(rows.reduce<RunningSum>((sum, row) => addToSum(sum, loanPartOf(row)), 0n));

/** As the app writes every Installment of a plan: Upcoming, with no repeat field set. */
const isPlainInstallment = (row: Entry): boolean =>
  row.scheduleKind === 'upcoming' &&
  [
    row.repeatUnit,
    row.repeatEvery,
    row.repeatEndOn,
    row.seriesId,
    row.seriesDay,
    row.seriesOn,
  ].every((field) => field === null);

/**
 * The dates (soonest first) are steps of the Loan's interval, none twice, with at most `made`
 * steps left out between the first and the last: a row in the middle may have been paid. By months
 * and years the day is the highest one in the set, or the last day of a shorter month; the first
 * date must keep to that too.
 */
export function datesFitInterval(
  dates: readonly CivilDate[],
  interval: ReturnType<typeof loanInterval>,
  made: number,
): boolean {
  const [first] = dates;
  if (first === undefined) return false;
  const day = Math.max(...dates.map((date) => civilDateParts(date).day));
  const byMonth = interval.unit === 'monthly' || interval.unit === 'yearly';
  if (byMonth && civilDateParts(first).day !== day && periodOf('month', first).to !== first) {
    return false;
  }
  const rule = {
    dueOn: first,
    repeatEvery: interval.every,
    repeatUnit: interval.unit,
    repeatEndOn: null,
    seriesOn: null,
    seriesDay: day,
  };
  let found = 0;
  for (let step = 0; step - found <= made && step < SERIES_PERIOD_CAP; step += 1) {
    if (occurrenceOn(rule, step) === dates[found]) found += 1;
    if (found === dates.length) return true;
  }
  return false;
}

/** The waiting rows by the plan they were written with, oldest plan first. */
function setsOf(loan: Loan, waiting: readonly Entry[], made: number): InstallmentSet[] {
  const times = [...new Set(waiting.map((row) => row.createdAt))].sort((a, b) => a - b);
  return times.map((createdAt) => {
    const rows = waiting
      .filter((row) => row.createdAt === createdAt)
      .sort((a, b) => compareCivilDates(dueDateOf(a), dueDateOf(b)));
    const fitsInterval = datesFitInterval(rows.map(dueDateOf), loanInterval(loan), made);
    return { createdAt, rows, total: totalOf(rows), fitsInterval };
  });
}

const hasSeveral = (set: InstallmentSet): boolean => set.rows.length > 1;

function doubledLoan(loan: Loan, rows: readonly Entry[]): DoubledLoan | null {
  const count = loan.installmentCount;
  if (loan.planKind !== 'installments' || loan.isArchived || count === null) return null;
  const waiting = rows.filter(isWaitingInstallment);
  if (!waiting.every((row) => matchesLoan(loan, row) && isPlainInstallment(row))) return null;
  const made = loanPaymentsMade(loan, rows);
  if (waiting.length + made <= count) return null;
  const left = loanRemaining(
    loanStarted(loan, rows),
    loanPaid(loan, rows),
    loanForgiven(loan, rows),
  );
  const total = totalOf(waiting);
  if (isTooLarge(left) || isTooLarge(total) || total <= left) return null;
  const sets = setsOf(loan, waiting, made);
  if (sets.filter(hasSeveral).length < 2) return null;
  const couldStay = sets.filter((set) => set.total === left);
  const canRemoveSet =
    sets.length === 2 && couldStay.length > 0 && couldStay.every((set) => set.fitsInterval);
  return { kind: 'doubled', waiting: total, left, made, sets, canRemoveSet };
}

/**
 * What is stored wrong on a Loan, from all of its Entries; null for nothing. Mixed goes first:
 * with a payment that does not count, what is left is not to be trusted. A healthy Loan must never
 * be named, so a waiting row that the app does not write as an Installment keeps it silent.
 */
export function loanFault(loan: Loan, entries: readonly Entry[]): LoanFault | null {
  const rows = entries.filter((row) => row.loanId === loan.id);
  const payments = rows.filter(
    (row) => row.kind === 'loan-payment' && row.status === 'posted' && !matchesLoan(loan, row),
  );
  return payments.length > 0 ? { kind: 'mixed', payments } : doubledLoan(loan, rows);
}

/** Waiting payments of one Loan that is no longer stored. */
export interface LostLoan {
  readonly loanId: string;
  /** The Loan is still in Recently Deleted. */
  readonly inBin: boolean;
  readonly rows: readonly Entry[];
}

/**
 * The payments that still wait for a Loan that is gone, by Loan. The rows given are those whose
 * Loan is not stored; a Loan deleted in the ordinary way leaves none that wait.
 */
export function lostLoans(
  rows: readonly { readonly entry: Entry; readonly inBin: boolean }[],
): LostLoan[] {
  const lost = new Map<string, { loanId: string; inBin: boolean; rows: Entry[] }>();
  for (const { entry, inBin } of rows) {
    if (entry.loanId === null || !isWaitingInstallment(entry)) continue;
    const found = lost.get(entry.loanId) ?? { loanId: entry.loanId, inBin, rows: [] };
    found.rows.push(entry);
    lost.set(entry.loanId, found);
  }
  return [...lost.values()];
}
