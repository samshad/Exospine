import { addMonths } from '../dates/add-months';
import { addDays, compareCivilDates, type CivilDate } from '../dates/civil-date';
import type { Entry } from '../entries/entry';
import { mayHaveSchedule } from '../entries/entry-kind-rules';
import { sumTotals, type TotalAmount, totalFromBigInt } from '../money/total-amount';
import { monthlyEquivalent } from './monthly-equivalent';
import { projectSeries } from './projection';
import { dueDateOf } from './waiting-window';

/** The next 12 months: today through the day before the same date next year (O4). */
export function nextYearRange(today: CivilDate) {
  return { from: today, to: addDays(addMonths(today, 12), -1) };
}

/** How many times the Series charges in the next 12 months: the stored one if due today or later, plus the projected ones. */
export function occurrencesIn12Months(entry: Entry, today: CivilDate): number {
  const range = nextYearRange(today);
  const stored = dueDateOf(entry);
  const storedCounts =
    compareCivilDates(stored, range.from) >= 0 && compareCivilDates(stored, range.to) <= 0;
  const projected = projectSeries(entry, range).filter((date) => date !== stored);
  return (storedCounts ? 1 : 0) + projected.length;
}

/** What a Series moves in the next 12 months: its amount times its real dates there. */
export function next12MonthsAmount(entry: Entry, today: CivilDate): TotalAmount {
  return totalFromBigInt(BigInt(entry.amount) * BigInt(occurrencesIn12Months(entry, today)));
}

export interface SeriesTotals {
  /** Costs only: what the costs come to a month. */
  readonly monthly: TotalAmount;
  /** Costs only: what the costs come to in the next 12 months. */
  readonly next12: TotalAmount;
  /** What the income comes to a month. */
  readonly incomeMonthly: TotalAmount;
}

const monthlyOf = (entry: Entry): TotalAmount =>
  monthlyEquivalent(entry.amount, entry.repeatEvery, entry.repeatUnit);

/**
 * Whether a Series row counts as a cost: an outflow, never a Transfer (it moves the person's own
 * money), and of a kind that may wait (a waiting Balance Correction is never paid).
 */
export const isCountedCost = (entry: Entry): boolean =>
  entry.direction === 'outflow' && entry.transferGroup === null && mayHaveSchedule(entry.kind);

/**
 * The headline totals of one currency's Series. Costs are the outflows; an income never cancels a
 * cost, and a Transfer moves money between the person's own Accounts, so it is never a cost.
 */
export function seriesTotals(series: readonly Entry[], today: CivilDate): SeriesTotals {
  const counted = series.filter(isCountedCost);
  const income = series.filter(
    (entry) => entry.direction === 'inflow' && mayHaveSchedule(entry.kind),
  );
  return {
    monthly: sumTotals(counted.map(monthlyOf)),
    next12: sumTotals(counted.map((entry) => next12MonthsAmount(entry, today))),
    incomeMonthly: sumTotals(income.map(monthlyOf)),
  };
}
