import {
  addTotalAmounts,
  type Goal,
  type GoalReachedCheck,
  goalReached,
  goalSaved,
  parseGoalId,
  type TotalAmount,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { getGoal, goalSavedTotals } from '../repositories/goals-repository';

/**
 * Asks whether a payment reaches a Goal (02 §4.7.3): Saved is read here, in the write that pays,
 * and each paid row group is added to it, so later payments in the same write see the earlier
 * ones. A Goal that is gone or archived is never Reached.
 */
export async function goalReachedCheck(
  client: ReadClient,
  goalIds: readonly (string | null)[],
): Promise<GoalReachedCheck> {
  const known = new Map<string, { goal: Goal; saved: TotalAmount }>();
  for (const text of new Set(goalIds)) {
    const id = text === null ? null : parseGoalId(text);
    const goal = id?.ok ? await getGoal(client, id.value) : null;
    if (text !== null && goal !== null && !goal.isArchived) {
      known.set(text, { goal, saved: (await goalSavedTotals(client, goal)).saved });
    }
  }
  return (goalId, paid) => {
    const one = known.get(goalId);
    if (one === undefined) return false;
    one.saved = addTotalAmounts(one.saved, goalSaved(one.goal, paid));
    return goalReached(one.goal, one.saved);
  };
}
