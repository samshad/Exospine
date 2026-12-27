import { useArchivedGoals, useGoals, useGoalSavedTotals, useReorderGoals } from '@/db/goals';
import type { Goal, GoalId } from '@/domain';
import { loadState } from '@/shared/lib/load-status';

import {
  type GoalRowStatus,
  goalRowStatus,
  type ManageGoalItem,
  type ManageGoalsPageData,
  manageGoalItem,
} from '../model/manage-goals';
import { useManageList } from './use-manage-list';

/** Container for Manage goals: the shared Manage list over the open and archived Goals. */
export function useManageGoals(): ManageGoalsPageData {
  const goals = useGoals();
  const archivedGoals = useArchivedGoals();
  const reorder = useReorderGoals();
  return useManageList<GoalId, Goal, ManageGoalItem>({
    open: goals.data,
    archived: archivedGoals.data,
    state: loadState([goals, archivedGoals]),
    toItem: manageGoalItem,
    write: (order, options) => {
      reorder.mutate(order, options);
    },
  });
}

/** A row's own read of Saved, turned into its status line (the target alone until it loads). */
export function useGoalRowStatus(item: ManageGoalItem): GoalRowStatus {
  const totals = useGoalSavedTotals(item);
  return goalRowStatus({ targetAmount: item.target }, totals.data?.saved ?? null);
}
