import { useBulkRemoveReads } from '@/db';
import { useBulkRemoveGoal } from '@/db/goals';
import { useBulkRemove } from '@/components/domain/selection/use-bulk-remove';
import { useTickedPress } from '@/components/domain/selection/use-ticked-press';
import type { GoalId, Selection, SelectionActions } from '@/domain';

import { BULK_REMOVE_GOAL_FAILED_TEXT, goalRemovedText } from '../model/goal-messages';

/**
 * "Remove from this goal" in the Selection bar. Writes the selected rows as read for the press, then toasts
 * with Undo through the shared bulk flow; a refused write keeps the selection.
 */
export function useRemoveFromGoalAction(
  selection: Selection,
  goalId: GoalId,
): { actions: SelectionActions; saving: boolean } {
  const remove = useBulkRemoveGoal();
  const { save, readRows, undo } = useBulkRemoveReads(selection.keys);
  const press = useTickedPress(selection, readRows);
  const run = useBulkRemove({
    selection,
    save,
    press,
    pending: remove.isPending,
    write: (rows) => remove.mutateAsync({ rows, goalId }),
    undo,
    doneText: goalRemovedText,
    failedText: BULK_REMOVE_GOAL_FAILED_TEXT,
  });
  return { actions: { removeGoal: run }, saving: remove.isPending };
}
