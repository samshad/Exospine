/**
 * The Goals sub-barrel: every db export of the Goals area. `src/db/index.ts` re-exports it with
 * one line. Only Goal screens import it, so Goal db code stays out of the main chunk.
 */
export { useGoalEntries, useGoalEntryCount, useGoalSelectAllKeys } from './hooks/use-goal-entries';
export {
  useArchivedGoals,
  useGoal,
  useGoalSavedTotals,
  useGoalSavedTotalsList,
  useGoals,
  useLastContribution,
} from './hooks/use-goals';
export { useGoalTotalDisplay } from './hooks/use-goal-total-display';
export { goalKeys } from './hooks/query-keys/goals';
export type { GoalRow } from './repositories/goal-row';
export type { GoalSavedTotals, LastContribution } from './repositories/goals-repository';
export {
  type SaveGoalContributionInput,
  useSaveGoalContribution,
} from './hooks/use-goal-contribution';
export {
  type DeleteGoalInput,
  type DeleteGoalResult,
  type UndoDeleteGoalInput,
  useDeleteGoal,
  useUndoDeleteGoal,
} from './hooks/use-goal-delete';
export {
  type ReorderGoalsInput,
  useArchiveGoal,
  useCreateGoal,
  useReorderGoals,
  useUnarchiveGoal,
  useUpdateGoal,
  type UpdateGoalResult,
} from './hooks/use-goal-writes';
export {
  type BulkRemoveGoalInput,
  type BulkRemoveGoalResult,
  useBulkRemoveGoal,
} from './hooks/use-bulk-remove-goal';
