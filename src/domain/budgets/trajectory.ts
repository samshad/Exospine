import { compareCivilDates, daysBetween, type CivilDate } from '../dates/civil-date';
import { addToSum, totalFromSum, TOO_LARGE, type RunningSum } from '../money/total-amount';
import type { Budget } from './budget';
import type { DayTotal } from './breakdown';
import type { TrajectoryMode, TrajectoryRange } from './view-choices';
import { isOpenEndedPeriod, type BudgetPeriod } from './period';

/** One value per day number of the axis; null where the line has no day (after today, past a short period). */
export type TrajectoryPoints = readonly (number | null)[];

/** A prior period's line, labelled with its range. */
export interface TrajectoryPriorLine {
  readonly from: CivilDate;
  readonly to: CivilDate;
  readonly points: TrajectoryPoints;
}

export interface TrajectorySeries {
  /** Day numbers 1..N: to today in `to-today`, to the end of the longest period in `full`. */
  readonly axis: readonly number[];
  readonly current: TrajectoryPoints;
  readonly prior: readonly TrajectoryPriorLine[];
  /** The Budget amount, in Cumulative mode only. */
  readonly limit: number | null;
  /** A total anywhere was too large to count: no points at all. */
  readonly tooLarge: boolean;
}

export interface TrajectoryInput {
  readonly budget: Pick<Budget, 'amount'>;
  readonly period: BudgetPeriod;
  readonly today: CivilDate;
  readonly days: readonly DayTotal[];
  readonly prior: readonly { readonly period: BudgetPeriod; readonly days: readonly DayTotal[] }[];
  readonly mode: TrajectoryMode;
  readonly range: TrajectoryRange;
}

/** Days in a period; an open-ended one (an ongoing Budget) runs from its start to today, at least one. */
function lengthOf(period: BudgetPeriod, today: CivilDate): number {
  const to = isOpenEndedPeriod(period) ? today : period.to;
  return Math.max(1, daysBetween(period.from, to) + 1);
}

/** A line of values for each day of a period, or null when a total was too large. */
function lineOf(
  period: BudgetPeriod,
  days: readonly DayTotal[],
  mode: TrajectoryMode,
  length: number,
): (number | null)[] | null {
  const perDay: RunningSum[] = Array.from({ length }, () => 0n);
  for (const d of days) {
    const at = daysBetween(period.from, d.day);
    if (at < 0 || at >= length) continue;
    perDay[at] = addToSum(perDay[at] ?? 0n, d.total);
  }
  const out: number[] = [];
  let running = 0n;
  for (const day of perDay) {
    if (day === TOO_LARGE) return null;
    running = mode === 'daily' ? day : running + day;
    const value = totalFromSum(running);
    if (value === TOO_LARGE) return null;
    out.push(value);
  }
  return out;
}

const padded = (line: readonly (number | null)[], axisLength: number): (number | null)[] =>
  Array.from({ length: axisLength }, (_, i) => line[i] ?? null);

/**
 * The day-by-day line of a Budget period, with the prior periods lined up by day number (story 100).
 * The current line stops at today in both ranges (days still to come have no value). `to-today` ends
 * the axis at today's day number and cuts the prior lines there, so they compare "by this day";
 * `full` runs the axis to the end of the longest period.
 */
export function trajectorySeries(input: TrajectoryInput): TrajectorySeries {
  const { budget, period, today, mode, range } = input;
  const currentLength = lengthOf(period, today);
  const todayNumber =
    compareCivilDates(today, period.from) < 0 ? 0 : daysBetween(period.from, today) + 1;
  const axisLength =
    range === 'to-today'
      ? Math.max(1, Math.min(todayNumber, currentLength))
      : Math.max(currentLength, ...input.prior.map((p) => lengthOf(p.period, today)));
  const axis = Array.from({ length: axisLength }, (_, i) => i + 1);
  const current = lineOf(period, input.days, mode, currentLength);
  const prior = input.prior.map((p) => ({
    period: p.period,
    line: lineOf(p.period, p.days, mode, lengthOf(p.period, today)),
  }));
  if (current === null || prior.some((p) => p.line === null)) {
    return { axis, current: [], prior: [], limit: null, tooLarge: true };
  }
  return {
    axis,
    current: padded(current.slice(0, todayNumber), axisLength),
    prior: prior.map((p) => ({
      from: p.period.from,
      to: p.period.to,
      points: padded(p.line ?? [], axisLength),
    })),
    limit: mode === 'cumulative' ? budget.amount : null,
    tooLarge: false,
  };
}
