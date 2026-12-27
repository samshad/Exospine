import { compareCivilDates, type CivilDate } from '../dates/civil-date';
import { namedAmountProblems, type NamedAmountProblem } from '../named-amount';
import type { Goal } from './goal';

export type GoalProblem = NamedAmountProblem | 'currency-locked' | 'date-in-past';

/** What a Goal form is checked against: today, the stored Goal (null when new) and its Contributions. */
export interface GoalContext {
  readonly today: CivilDate;
  readonly stored: Pick<Goal, 'currency' | 'targetDate'> | null;
  /** Entries linked to the Goal, of any status or direction: any one locks the currency (story 18). */
  readonly contributions: number;
}

/**
 * Every problem found, in a fixed order, each at most once (stories 17 to 19). The editor needs a
 * Target above zero. The Currency is locked once a Contribution exists; a past target date is an
 * error only when the form's date differs from the stored one.
 */
export function validateGoal(
  goal: Pick<Goal, 'name' | 'currency' | 'targetAmount' | 'targetDate'>,
  ctx: GoalContext,
): GoalProblem[] {
  const problems: GoalProblem[] = namedAmountProblems({ ...goal, amount: goal.targetAmount });
  const storedCurrency = ctx.stored?.currency ?? goal.currency;
  if (ctx.contributions > 0 && storedCurrency !== goal.currency) {
    problems.push('currency-locked');
  }
  const { targetDate } = goal;
  const changed = ctx.stored?.targetDate !== targetDate;
  if (targetDate !== null && changed && compareCivilDates(targetDate, ctx.today) < 0) {
    problems.push('date-in-past');
  }
  return problems;
}
