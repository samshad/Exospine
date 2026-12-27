import { useRowActions } from '@/components/domain';

import type { BudgetRowActions } from '../model/manage-budgets';
import { useBudgetRuns } from './use-budget-lists';

/**
 * Archive, Restore and Delete from a Manage row. Each acts at once with its Undo toast and runs
 * through the shared row runner, so a second action waits while one is in flight.
 */
export function useBudgetRowActions(): BudgetRowActions {
  const runs = useBudgetRuns();
  return useRowActions({ ...runs, unarchive: runs.restore });
}
