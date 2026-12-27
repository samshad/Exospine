import { planRemoveFromBudget } from '@/domain';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { removeFromBudgetStatements } from '../repositories/bulk-statements';
import { type BulkRemoveInput, type BulkRemoveResult, useBulkRemove } from './bulk-support';

export type BulkRemoveBudgetInput = BulkRemoveInput<'budgetId'>;

export type BulkRemoveBudgetResult = BulkRemoveResult;

/** Removes the selected Entries from one Budget in one batch: clears Manual links, excludes the Automatic ones up to the cap. */
export function useBulkRemoveBudget(): UseMutationResult<
  BulkRemoveBudgetResult,
  DbError,
  BulkRemoveBudgetInput
> {
  return useBulkRemove<BulkRemoveBudgetInput, object>((unchanged, { budgetId }, now) => {
    const plan = planRemoveFromBudget(unchanged, budgetId);
    return {
      ...removeFromBudgetStatements(plan, budgetId, now),
      skipped: [{ reason: 'excluded-cap', count: plan.atCap }],
      extra: {},
    };
  });
}
