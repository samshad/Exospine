import { civilDateParts, compareCivilDates, type CivilDate } from '../dates/civil-date';
import { monthsBetween } from '../dates/date-steps';
import { divideRoundHalfAwayFromZero } from '../money/rounding';
import type { MinorUnits } from '../money/money';
import { clampedMinorUnits, type TotalAmount } from '../money/total-amount';
import type { Goal } from './goal';
import { goalReached, goalRemaining } from './progress';

export type GoalPace =
  | { readonly kind: 'pace'; readonly perMonth: MinorUnits; readonly months: number }
  | { readonly kind: 'passed' }
  | { readonly kind: 'reached' }
  | { readonly kind: 'none' };

/**
 * Months to count toward the target date (B10): whole months between the two months, one more when
 * the target's day of the month is after today's, never below 1 (a date 10 days away is 1 month).
 */
export function paceMonths(today: CivilDate, targetDate: CivilDate): number {
  const later = civilDateParts(targetDate).day > civilDateParts(today).day ? 1 : 0;
  return Math.max(1, monthsBetween(today, targetDate) + later);
}

/**
 * The monthly pace hint (story 20, 21): About `perMonth` for `months` month(s); `reached` when
 * nothing is left; `passed` when the date is before today; `none` with no target date.
 */
export function goalPace(
  goal: Pick<Goal, 'targetAmount' | 'targetDate'>,
  saved: TotalAmount,
  today: CivilDate,
): GoalPace {
  if (goal.targetDate === null) return { kind: 'none' };
  if (goalReached(goal, saved)) return { kind: 'reached' };
  if (compareCivilDates(goal.targetDate, today) < 0) return { kind: 'passed' };
  const months = paceMonths(today, goal.targetDate);
  const remaining = clampedMinorUnits(goalRemaining(goal, saved));
  const perMonth = divideRoundHalfAwayFromZero(BigInt(remaining), BigInt(months));
  return { kind: 'pace', perMonth: clampedMinorUnits(perMonth), months };
}
