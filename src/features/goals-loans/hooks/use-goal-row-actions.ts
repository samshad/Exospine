import { deleteTexts, type RunRef, rowRuns, useRowActions } from '@/components/domain';
import { heldRows } from '@/components/domain/held-rows';
import { useSaveState } from '@/db';
import { useArchiveGoal, useDeleteGoal, useUnarchiveGoal, useUndoDeleteGoal } from '@/db/goals';
import type { GoalId } from '@/domain';
import { useHoldsAny } from '@/shared/hooks/use-held-saves';
import {
  archiveFailedText,
  undoArchiveFailedText,
  unarchiveFailedText,
} from '@/shared/lib/manage-row-texts';

import {
  archivedText,
  deletedText,
  deleteFailedText,
  unarchivedText,
} from '../model/goal-messages';
import type { GoalRowActions } from '../model/manage-goals';

/** The Goal a run acts on: its id and the name the toasts show. */
export type GoalRef = RunRef<GoalId>;

/** The Archive, Unarchive and Delete runs with their Undo toasts, once for the Manage rows (and the editor). */
export function useGoalRuns() {
  const archive = useArchiveGoal();
  const unarchive = useUnarchiveGoal();
  const remove = useDeleteGoal();
  const undoDelete = useUndoDeleteGoal();
  return rowRuns({
    archive: archive.mutateAsync,
    unarchive: unarchive.mutateAsync,
    remove: (goalId) => remove.mutateAsync({ goalId }),
    undoDelete: ({ itemId }) => undoDelete.mutateAsync({ itemId }),
    archivedText,
    archiveFailedText,
    undoArchiveFailedText,
    unarchivedText,
    unarchiveFailedText,
    deletedText,
    deleteFailedText,
    undoDeleteFailedText: deleteTexts('goal').undoFailed,
  });
}

/**
 * Archive, Unarchive and Delete from a Manage row. Each acts at once with its Undo toast and runs
 * through the shared row runner, so a second action waits while one is in flight.
 */
export function useGoalRowActions(): GoalRowActions {
  const actions = useRowActions(useGoalRuns());
  return {
    ...actions,
    // Asked at the press too, which can come before the button is drawn off (#700).
    remove: (item) => {
      if (!heldRows.holdsAny([item.id])) actions.remove(item);
    },
  };
}

/**
 * A row's Delete is off while a save of its Goal is not settled: that save goes last, so the Delete
 * would take the Goal away before it. `wait` is what the line under the buttons says.
 */
export function useGoalDeleteWait(id: GoalId) {
  const held = useHoldsAny(heldRows, [id]);
  const { failedSinceIdle, unsavedCount } = useSaveState();
  return { held, wait: { kept: held && failedSinceIdle, unsavedCount } };
}
