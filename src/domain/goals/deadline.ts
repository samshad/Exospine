import { daysBetween, type CivilDate } from '../dates/civil-date';
import type { TotalAmount } from '../money/total-amount';
import type { Goal } from './goal';
import { goalReached } from './progress';

/** `left` and `overdue` carry whole days (at least 1); `today` is the target day itself. */
export type GoalDeadline =
  | { readonly kind: 'left'; readonly days: number }
  | { readonly kind: 'today'; readonly days: 0 }
  | { readonly kind: 'overdue'; readonly days: number }
  | { readonly kind: 'none' };

/** Where a Goal stands against its target date (story 25); none when reached or without a date. */
export function goalDeadline(
  goal: Pick<Goal, 'targetAmount' | 'targetDate'>,
  saved: TotalAmount,
  today: CivilDate,
): GoalDeadline {
  if (goal.targetDate === null || goalReached(goal, saved)) return { kind: 'none' };
  const days = daysBetween(today, goal.targetDate);
  if (days > 0) return { kind: 'left', days };
  if (days === 0) return { kind: 'today', days: 0 };
  return { kind: 'overdue', days: -days };
}
