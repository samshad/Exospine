import { occurrenceOn, SERIES_PERIOD_CAP } from '../schedule/recurrence';
import { err, ok, type Result } from '../result';
import { clampedMinorUnits } from '../money/total-amount';
import { divideRoundHalfAwayFromZero } from '../money/rounding';
import type { MinorUnits } from '../money/money';
import type { RepeatUnit } from '../entries/entry';
import { civilDateParts, type CivilDate } from '../dates/civil-date';
import { periodOf } from '../dates/period';
import { interestToFit, loanPartOf, moneyOf } from './loan-part';

/** One waiting Installment to write. */
export interface Installment {
  readonly dueOn: CivilDate;
  /** The full amount, interest included. */
  readonly amount: MinorUnits;
  readonly interest: MinorUnits | null;
}

/**
 * `amount`: nothing left to split. `count`: not a whole number from 1 to the cap, or too many for
 * every share to be at least one Minor Unit. `schedule`: no valid repeat or a date past year 9999.
 */
export type SplitProblem = 'amount' | 'count' | 'schedule';

export interface SplitInput {
  /** What is left to pay (Remaining). */
  readonly remaining: MinorUnits;
  readonly count: number;
  readonly every: number;
  readonly unit: RepeatUnit;
  readonly firstOn: CivilDate;
  /** The day the later dates keep, when `firstOn` is a short month's last day (`planDay`). */
  readonly dayOfMonth?: number | null;
  /** The amount paid each time: what it has above a share is that row's interest. */
  readonly payEach: MinorUnits | null;
}

/**
 * The day of the month an existing plan goes on with from `firstOn`: by months or years, a start on
 * the last day of its month with a day lower than the First due date's keeps the First due date's
 * day. Null otherwise: the plan keeps the day of `firstOn`.
 */
export function planDay(
  { firstDueDate }: { readonly firstDueDate: CivilDate | null },
  unit: RepeatUnit,
  firstOn: CivilDate,
): number | null {
  if (firstDueDate === null || (unit !== 'monthly' && unit !== 'yearly')) return null;
  if (periodOf('month', firstOn).to !== firstOn) return null;
  const { day } = civilDateParts(firstDueDate);
  return civilDateParts(firstOn).day < day ? day : null;
}

/**
 * The nearest whole share of `remaining` over `count` (a whole number, 1 or more) and the last
 * Installment's amount, which takes the rounding; null when either is under one Minor Unit.
 */
export function installmentShares(
  remaining: bigint,
  count: number,
): { readonly share: bigint; readonly last: bigint } | null {
  const share = divideRoundHalfAwayFromZero(remaining, BigInt(count));
  const last = remaining - share * BigInt(count - 1);
  return share < 1n || last < 1n ? null : { share, last };
}

/** The larger of the share and the last amount of `installmentShares`; null when that is null. */
export function largestShare(remaining: bigint, count: number): bigint | null {
  const shares = installmentShares(remaining, count);
  if (shares === null) return null;
  return shares.share > shares.last ? shares.share : shares.last;
}

/** The Loan parts are one even split of their sum: equal shares, the last one taking the rounding. */
export function isEvenSplit(rows: readonly Installment[]): boolean {
  if (rows.length === 0) return false;
  const parts = rows.map((row) => BigInt(loanPartOf(moneyOf(row))));
  const sum = parts.reduce((total, part) => total + part, 0n);
  const even = installmentShares(sum, rows.length);
  return (
    even !== null &&
    parts.every((part, i) => part === (i < rows.length - 1 ? even.share : even.last))
  );
}

/**
 * The most Installments, up to `atMost`, that `left` (one Minor Unit or more) splits into with
 * every share at least one Minor Unit; one always does.
 */
export function mostThatSplit(left: bigint, atMost: number): number {
  let count = atMost;
  while (count > 1 && installmentShares(left, count) === null) count -= 1;
  return count;
}

/** The due date of the Installment `step` places after `firstOn` (0 is `firstOn`); null past year 9999. */
export function installmentDueOn(
  firstOn: CivilDate,
  every: number,
  unit: RepeatUnit,
  step: number,
  dayOfMonth: number | null = null,
): CivilDate | null {
  const rule = {
    dueOn: firstOn,
    repeatEvery: every,
    repeatUnit: unit,
    repeatEndOn: null,
    seriesOn: null,
    seriesDay: dayOfMonth,
  };
  return occurrenceOn(rule, step);
}

/**
 * Splits what is left into `count` Installments (02 §4.8.4): each takes the nearest whole share
 * and the last takes the rounding, so the plan adds up exactly. A share below `payEach` makes a row
 * of `payEach` with the rest as interest; the shares are then the Loan parts. Due dates step from
 * the first due date by the interval, with the month-end and leap-year clamps of `occurrenceOn`.
 */
export function splitInstallments(input: SplitInput): Result<Installment[], SplitProblem> {
  const { remaining, count, payEach } = input;
  if (remaining <= 0) return err('amount');
  if (!Number.isInteger(count) || count < 1 || count > SERIES_PERIOD_CAP) return err('count');
  const shares = installmentShares(BigInt(remaining), count);
  if (shares === null) return err('count');
  const { share, last } = shares;
  const installments: Installment[] = [];
  for (let step = 0; step < count; step += 1) {
    const { firstOn, every, unit, dayOfMonth } = input;
    const dueOn = installmentDueOn(firstOn, every, unit, step, dayOfMonth);
    if (dueOn === null) return err('schedule');
    const part = clampedMinorUnits(step === count - 1 ? last : share);
    const above = payEach === null ? null : interestToFit(payEach, part);
    installments.push(
      payEach === null || above === null
        ? { dueOn, amount: part, interest: null }
        : { dueOn, amount: payEach, interest: clampedMinorUnits(BigInt(above)) },
    );
  }
  return ok(installments);
}
