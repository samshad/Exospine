import type { GoalId } from '@/domain';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { planDeleteGoal } from '../repositories/goal-delete-repository';
import { restoreStatements } from '../repositories/recently-deleted-restore';
import { saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import { type RowDeleteResult, useRowDelete, useUndoRowDelete } from './read-then-write';

export interface DeleteGoalInput {
  goalId: GoalId;
}

export type DeleteGoalResult = RowDeleteResult;

export interface UndoDeleteGoalInput {
  /** The bin item id `useDeleteGoal` returned. */
  itemId: string;
}

/**
 * Deletes a Goal with its Scheduled Entries in one batch; Posted and Skipped Entries keep the link.
 * The SQL guard holds the write back when the Goal went or was edited, or its Scheduled Entries changed,
 * after the read (a late link included); the delete then plans once more from fresh reads.
 */
export function useDeleteGoal(): UseMutationResult<DeleteGoalResult, DbError, DeleteGoalInput> {
  return useRowDelete('goals', 'goalId', saveKeys.goalDelete, planDeleteGoal, BIN_REFRESH, true);
}

/** Undoes a Goal delete while its Recently Deleted item is present. */
export function useUndoDeleteGoal(): UseMutationResult<void, DbError, UndoDeleteGoalInput> {
  return useUndoRowDelete(restoreStatements, BIN_REFRESH);
}
