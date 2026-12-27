import type { Goal, GoalId } from '@/domain';

import {
  archiveGoalStatement,
  createGoalStatement,
  reorderGoalsStatements,
  unarchiveGoalStatement,
  updateGoalStatement,
} from '../repositories/goal-writes-repository';
import { getGoal } from '../repositories/goals-repository';
import { saveKeys } from '../save/save-keys';
import { type ReorderRowsInput, rowWriteHooks } from './planned-write';
import { queryKeys } from './query-keys';
import {
  type CurrencyCheckedResult,
  type CurrencyCheckedRow,
  useCurrencyCheckedUpdate,
} from './use-currency-checked-update';

export type ReorderGoalsInput = ReorderRowsInput<Goal, GoalId>;

/** Every Goal write refreshes the Goal lists and the Saved reads (a currency change moves Saved). */
const statements = {
  create: createGoalStatement,
  update: updateGoalStatement,
  archive: archiveGoalStatement,
  unarchive: unarchiveGoalStatement,
  reorder: reorderGoalsStatements,
};
const invalidate = [queryKeys.goals, queryKeys.goalSaved, queryKeys.entriesCustomCurrencyUsageAll];
const hooks = rowWriteHooks<Goal, GoalId>({
  invalidate,
  statements,
  keys: { row: saveKeys.goal, action: saveKeys.goalAction, order: saveKeys.goalOrder },
});

export const useCreateGoal = hooks.useCreate;
/** `currency-kept`: the currency and the target stayed, because an Entry is linked to the Goal by now. */
export type UpdateGoalResult = CurrencyCheckedResult;

const GOAL_UPDATE: CurrencyCheckedRow<GoalId, Goal> = {
  keyOf: saveKeys.goalUpdate,
  statement: updateGoalStatement,
  readStored: getGoal,
  invalidate,
};

/**
 * The edit of a stored Goal: it has its own key, so that it goes last, and is checked afterwards.
 * `onLate` and `onUnchecked` are those of `useCurrencyCheckedUpdate`.
 */
export const useUpdateGoal = (
  onLate?: (result: UpdateGoalResult) => void,
  onUnchecked?: () => void,
) => useCurrencyCheckedUpdate<GoalId, Goal>(GOAL_UPDATE, onLate, onUnchecked);
export const useArchiveGoal = hooks.useArchive;
export const useUnarchiveGoal = hooks.useUnarchive;
export const useReorderGoals = hooks.useReorder;
