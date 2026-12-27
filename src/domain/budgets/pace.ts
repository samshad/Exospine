import { compareCivilDates, daysBetween, type CivilDate } from '../dates/civil-date';
import { divideRoundHalfAwayFromZero } from '../money/rounding';
import { isTooLarge, type TotalAmount } from '../money/total-amount';
import type { Budget } from './budget';
import { isOpenEndedPeriod, type BudgetPeriod } from './period';
import { remainingOf } from './progress';

/** The pace line of 03 §2.5.7: what to spend (or earn) a day, or by how much it is over or above. */
export type Pace =
  | { readonly kind: 'remaining'; readonly perDay: number; readonly daysLeft: number }
  | { readonly kind: 'needed'; readonly perDay: number; readonly daysLeft: number }
  | { readonly kind: 'over'; readonly amount: number; readonly daysLeft: number }
  | { readonly kind: 'above'; readonly amount: number; readonly daysLeft: number }
  | { readonly kind: 'none' };

const NONE: Pace = { kind: 'none' };

/**
 * The pace for the period holding `today`. Days left run through the last day, today included.
 * None when the Budget has no end, `today` is outside the period, or a total is too large.
 */
export function paceOf(
  budget: Pick<Budget, 'amount' | 'side'>,
  period: BudgetPeriod,
  today: CivilDate,
  counted: TotalAmount,
): Pace {
  if (isOpenEndedPeriod(period)) return NONE;
  if (compareCivilDates(today, period.from) < 0 || compareCivilDates(today, period.to) > 0) {
    return NONE;
  }
  const remaining = remainingOf(budget, counted);
  if (isTooLarge(counted) || isTooLarge(remaining)) return NONE;
  const daysLeft = daysBetween(today, period.to) + 1;
  if (remaining < 0) {
    const amount = -remaining;
    return budget.side === 'expense'
      ? { kind: 'over', amount, daysLeft }
      : { kind: 'above', amount, daysLeft };
  }
  const perDay = Number(divideRoundHalfAwayFromZero(BigInt(remaining), BigInt(daysLeft)));
  return { kind: budget.side === 'expense' ? 'remaining' : 'needed', perDay, daysLeft };
}

/** How far through the period `today` is, as a percent (today included); null outside it or for a period with no end. */
export function todayMarker(period: BudgetPeriod, today: CivilDate): number | null {
  if (isOpenEndedPeriod(period)) return null;
  if (compareCivilDates(today, period.from) < 0 || compareCivilDates(today, period.to) > 0) {
    return null;
  }
  const length = daysBetween(period.from, period.to) + 1;
  return ((daysBetween(period.from, today) + 1) / length) * 100;
}
