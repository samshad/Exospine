import { useAccounts, useSelectionRows } from '@/db';
import { useGoalSelectAllKeys } from '@/db/goals';
import {
  useSelectionBar,
  useSelectionKeys,
} from '@/components/domain/selection/use-selection-keys';
import type { GoalId, ListRow, Selection } from '@/domain';

/** Container for the Goal page's multi-select: the Entries list selection, scoped to one Goal. */
export function useGoalSelection(rows: readonly ListRow[], goalId: GoalId): Selection {
  const readGoalKeys = useGoalSelectAllKeys();
  const core = useSelectionKeys(rows, {
    resetKey: goalId,
    readAllKeys: () => readGoalKeys(goalId),
  });
  const bar = useSelectionBar(
    core.keys,
    useSelectionRows(core.keys).data,
    useAccounts().data ?? [],
  );
  return { ...core, bar };
}
