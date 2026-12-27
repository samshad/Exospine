import { addMonths } from '../dates/add-months';
import {
  civilDateParts,
  compareCivilDates,
  daysBetween,
  shiftMonth,
  type CivilDate,
} from '../dates/civil-date';
import { dayStep, LAST_CIVIL_DATE, monthsBetween } from '../dates/date-steps';
import type { Budget } from './budget';
import { isRepeatLength } from './schedule';

/** One period of a Budget: `index` counts from 0 at the start date; `from` and `to` are both inside it. */
export interface BudgetPeriod {
  readonly index: number;
  readonly from: CivilDate;
  readonly to: CivilDate;
}

type Schedule = Pick<Budget, 'periodUnit' | 'periodLength' | 'startDate' | 'endDate'>;

/** Months in one step of a monthly or yearly Budget, or 0 for a day-based or custom one. */
function monthsPerStep(budget: Schedule): number {
  if (budget.periodUnit === 'monthly') return budget.periodLength;
  return budget.periodUnit === 'yearly' ? 12 * budget.periodLength : 0;
}

/** Days in one step of a daily or weekly Budget, or 0 for a month-based or custom one. */
function daysPerStep(budget: Schedule): number {
  if (budget.periodUnit === 'daily') return budget.periodLength;
  return budget.periodUnit === 'weekly' ? 7 * budget.periodLength : 0;
}

/** The first day of period `k`, always counted from the start date (Jan 31, Feb 28, Mar 31), or null. */
function startOfPeriod(budget: Schedule, k: number): CivilDate | null {
  if (!Number.isInteger(k) || k < 0) return null;
  if (budget.periodUnit === 'custom') return k === 0 ? budget.startDate : null;
  if (!isRepeatLength(budget.periodLength)) return null;
  const days = daysPerStep(budget);
  if (days > 0) return dayStep(budget.startDate, k * days);
  const months = k * monthsPerStep(budget);
  const { year, month } = civilDateParts(budget.startDate);
  if (shiftMonth(year, month, months).year > civilDateParts(LAST_CIVIL_DATE).year) return null;
  return addMonths(budget.startDate, months);
}

/** A period with no end: it belongs to an ongoing Budget (its last day is `LAST_CIVIL_DATE`). */
export const isOpenEndedPeriod = (period: Pick<BudgetPeriod, 'to'>): boolean =>
  period.to === LAST_CIVIL_DATE;

/** The Budget's whole span, first day to last (`LAST_CIVIL_DATE` when it has no end date). */
export function budgetSpan(budget: Pick<Budget, 'startDate' | 'endDate'>): {
  readonly from: CivilDate;
  readonly to: CivilDate;
} {
  return { from: budget.startDate, to: budget.endDate ?? LAST_CIVIL_DATE };
}

/**
 * Period `k` from the start date: it ends the day before period `k + 1` starts. A custom range is
 * one period (to its end, or to `LAST_CIVIL_DATE` when open). An end date cuts the last period
 * short. Null for a period that does not exist (negative, fractional, past the end date or year 9999).
 */
export function periodAt(budget: Schedule, k: number): BudgetPeriod | null {
  const from = startOfPeriod(budget, k);
  if (from === null) return null;
  const { endDate } = budget;
  if (endDate !== null && compareCivilDates(from, endDate) > 0) return null;
  const next = startOfPeriod(budget, k + 1);
  const natural = next === null ? LAST_CIVIL_DATE : (dayStep(next, -1) ?? LAST_CIVIL_DATE);
  const to = endDate !== null && compareCivilDates(natural, endDate) > 0 ? endDate : natural;
  return { index: k, from, to };
}

/** A step number at or one above the period holding `date` (never below it), refined by the caller. */
function estimateIndex(budget: Schedule, date: CivilDate): number {
  const days = daysPerStep(budget);
  if (days > 0) return Math.floor(daysBetween(budget.startDate, date) / days);
  const months = monthsBetween(budget.startDate, date);
  return Math.floor(months / monthsPerStep(budget));
}

/**
 * The index of the period holding `date`, or null when the date is before the start, after the end
 * date, or the schedule has no valid period for it.
 */
export function periodIndexOf(budget: Schedule, date: CivilDate): number | null {
  if (compareCivilDates(date, budget.startDate) < 0) return null;
  if (budget.endDate !== null && compareCivilDates(date, budget.endDate) > 0) return null;
  if (budget.periodUnit === 'custom') return periodAt(budget, 0) === null ? null : 0;
  if (!isRepeatLength(budget.periodLength)) return null;
  let k = estimateIndex(budget, date);
  for (;;) {
    const from = startOfPeriod(budget, k);
    if (k > 0 && (from === null || compareCivilDates(from, date) > 0)) k -= 1;
    else break;
  }
  return periodAt(budget, k) === null ? null : k;
}

/**
 * The period to show for `today`: the one holding it; the first one before the start (story 57);
 * the last one after the end (story 58).
 */
export function currentPeriodIndex(budget: Schedule, today: CivilDate): number {
  const holding = periodIndexOf(budget, today);
  if (holding !== null) return holding;
  if (compareCivilDates(today, budget.startDate) < 0 || budget.endDate === null) return 0;
  return periodIndexOf(budget, budget.endDate) ?? 0;
}

/** True when the end date is before `today` (the last period ends on it); never for a Budget with no end date. */
export function budgetEnded(budget: Schedule, today: CivilDate): boolean {
  return budget.endDate !== null && compareCivilDates(budget.endDate, today) < 0;
}
