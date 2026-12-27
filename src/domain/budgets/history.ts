import { compareCivilDates, isWithin, type CivilDate } from '../dates/civil-date';
import { divideRoundHalfAwayFromZero } from '../money/rounding';
import {
  isTooLarge,
  sumTotals,
  TOO_LARGE,
  totalFromBigInt,
  type TotalAmount,
} from '../money/total-amount';
import type { DayTotal } from './breakdown';
import type { Budget } from './budget';
import { currentPeriodIndex, periodAt, type BudgetPeriod } from './period';
import { budgetProgress, type BudgetProgress } from './progress';

export interface PeriodRow {
  readonly period: BudgetPeriod;
  /** The current index minus this period's index: the `?period=` number (0 is the current one). */
  readonly offset: number;
  readonly total: TotalAmount;
  readonly progress: BudgetProgress;
  /** The period holds today (the "Current period" tag); an ended Budget's last period does not. */
  readonly current: boolean;
  /** The period ended before today, so it counts in averages (§9 P7). */
  readonly finished: boolean;
}

/** Up to `count` periods from the current one back to the first, current first (stories 101, 102). */
export function historyPeriods(budget: Budget, today: CivilDate, count: number): BudgetPeriod[] {
  const periods: BudgetPeriod[] = [];
  const first = currentPeriodIndex(budget, today);
  for (let k = first; k >= first - count + 1; k -= 1) {
    const period = periodAt(budget, k);
    if (period === null) break;
    periods.push(period);
  }
  return periods;
}

const totalOf = (period: BudgetPeriod, days: readonly DayTotal[]): TotalAmount =>
  sumTotals(days.filter((d) => isWithin(d.day, period.from, period.to)).map((d) => d.total));

/**
 * One row per period, folding the day totals into it. `periods` is the list from `historyPeriods`
 * (or more of it), so its first period is the one the `?period=` offsets count from.
 */
export function periodRows(input: {
  readonly budget: Budget;
  readonly periods: readonly BudgetPeriod[];
  readonly days: readonly DayTotal[];
  readonly today: CivilDate;
}): PeriodRow[] {
  const { budget, periods, days, today } = input;
  const firstIndex = periods[0]?.index ?? 0;
  return periods.map((period) => {
    const total = totalOf(period, days);
    return {
      period,
      offset: firstIndex - period.index,
      total,
      progress: budgetProgress(budget, total),
      current: isWithin(today, period.from, period.to),
      finished: compareCivilDates(period.to, today) < 0,
    };
  });
}

/** The totals of the finished periods: the current one is unfinished and left out (§9 P7). */
export const completedTotals = (rows: readonly PeriodRow[]): TotalAmount[] =>
  rows.filter((r) => r.finished).map((r) => r.total);

/** The mean of the totals, half away from zero; null when there are none, too large when one is. */
export function averageOf(totals: readonly TotalAmount[]): TotalAmount | null {
  if (totals.length === 0) return null;
  if (totals.some(isTooLarge)) return TOO_LARGE;
  const sum = totals.reduce<bigint>((s, t) => s + BigInt(t), 0n);
  return totalFromBigInt(divideRoundHalfAwayFromZero(sum, BigInt(totals.length)));
}
