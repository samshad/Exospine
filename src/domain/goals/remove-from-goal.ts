import type { Entry } from '../entries/entry';

export interface RemoveFromGoalPlan {
  /** Linked to this Goal: the link is cleared. */
  readonly clearLink: readonly Entry[];
  /** Not linked to this Goal, left as they are (ADR 0019 skip and count). */
  readonly notLinked: number;
}

/**
 * What "Remove from this goal" does to each selected Entry (story 28, ADR 0019): an Entry linked
 * to the Goal has its link cleared; any other Entry is counted, not written.
 */
export function planRemoveFromGoal(rows: readonly Entry[], goalId: string): RemoveFromGoalPlan {
  const clearLink = rows.filter((row) => row.goalId === goalId);
  return { clearLink, notLinked: rows.length - clearLink.length };
}
