import { planRemoveFromGoal } from '@/domain';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { removeFromGoalStatements } from '../repositories/bulk-statements';
import { type BulkRemoveInput, type BulkRemoveResult, useBulkRemove } from './bulk-support';

export type BulkRemoveGoalInput = BulkRemoveInput<'goalId'>;

export interface BulkRemoveGoalResult extends BulkRemoveResult {
  /** Selected Entries that were not linked to this Goal: left as they are (ADR 0019). */
  readonly notLinked: number;
}

/** Removes the selected Entries from one Goal in one batch: clears `goal_id` (both halves of a Transfer). */
export function useBulkRemoveGoal(): UseMutationResult<
  BulkRemoveGoalResult,
  DbError,
  BulkRemoveGoalInput
> {
  return useBulkRemove<BulkRemoveGoalInput, { notLinked: number }>((unchanged, { goalId }, now) => {
    const plan = planRemoveFromGoal(unchanged, goalId);
    return {
      ...removeFromGoalStatements(plan, now),
      skipped: [],
      extra: { notLinked: plan.notLinked },
    };
  });
}
