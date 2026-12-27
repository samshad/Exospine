import type { Budget, BudgetId, UtcMillis } from '@/domain';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient, Statement } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import {
  planDeleteBudget,
  undoDeleteBudgetStatements,
} from '../repositories/budget-delete-repository';
import {
  archiveBudgetStatement,
  budgetNotCreated,
  type BudgetSaved,
  createBudgetStatement,
  readBudgetSave,
  reorderBudgetsStatements,
  saveBudgetStatements,
  unarchiveBudgetStatement,
  updateBudgetStatement,
} from '../repositories/budgets-repository';
import { NOT_SAVED_TEXT, saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import { type ReorderRowsInput, rowWriteHooks } from './planned-write';
import {
  type RowDeleteResult,
  useReadThenWrite,
  useRowDelete,
  useUndoRowDelete,
} from './read-then-write';
import { queryKeys } from './query-keys';

export type ReorderBudgetsInput = ReorderRowsInput<Budget, BudgetId>;

/**
 * Every Budget write refreshes the Budgets and the Budget totals and counted reads (both sit under
 * `['entries', …]`), so a rule change never leaves a stale total.
 */
const BUDGET_REFRESH = [
  queryKeys.budgets,
  queryKeys.budgetTotalsAll,
  queryKeys.budgetCountedAll,
  queryKeys.entriesCustomCurrencyUsageAll,
];
const hooks = rowWriteHooks<Budget, BudgetId>({
  keys: { row: saveKeys.budget, action: saveKeys.budgetAction, order: saveKeys.budgetOrder },
  statements: {
    create: createBudgetStatement,
    update: updateBudgetStatement,
    archive: archiveBudgetStatement,
    unarchive: unarchiveBudgetStatement,
    reorder: reorderBudgetsStatements,
  },
  invalidate: BUDGET_REFRESH,
});

/** The Budget to save, and as the editor read it (left out: its lists were not changed). */
export interface BudgetEdit extends Budget {
  readonly opened?: Budget;
}

/**
 * What a save that the Save Tracker kept has to tell, once it was tried again. `unchecked`: its
 * check keeps failing and goes on, so what became of it still comes. `unanswered`: this tab stops
 * saving and the last try failed too, so nothing more comes.
 */
export type LateBudget =
  | { readonly budget: Budget; readonly saved: BudgetSaved }
  | { readonly kind: 'unchecked' | 'unanswered' };

type BudgetPress = BudgetSaved & { readonly pressedAt: UtcMillis };

/**
 * A save of the editor with the check that follows it. One that was held back is an error for a
 * press that waits. `onLate` hears of a kept one, also after it heard "unchecked".
 */
function useBudgetSave<Input extends Budget>(
  statements: (input: Input, now: UtcMillis) => Statement[],
  check: (client: ReadClient, input: Input, pressedAt: UtcMillis) => Promise<BudgetSaved>,
  onLate?: (late: LateBudget) => void,
): UseMutationResult<BudgetPress, DbError, Input> {
  return useReadThenWrite<Input, BudgetPress>(
    (_client, input, now) =>
      Promise.resolve({
        key: saveKeys.budget(input.id),
        statements: statements(input, now),
        result: { kind: 'saved', gone: [], pressedAt: now },
      }),
    BUDGET_REFRESH,
    async (client, input, { pressedAt }, { again, late, notWritten }) => {
      const saved = await again(() => check(client, input, pressedAt)).catch((error: unknown) => {
        if (late) onLate?.({ kind: 'unanswered' });
        throw error;
      });
      if (saved.kind === 'not-saved') {
        notWritten();
        if (!late) throw new StorageError(new Error(NOT_SAVED_TEXT));
      }
      return { ...saved, pressedAt };
    },
    // Always given: without it a kept save is never checked.
    (saved, _saidUnchecked, budget) => onLate?.({ budget, saved }),
    () => onLate?.({ kind: 'unchecked' }),
  );
}

/** Saves a new Budget; nothing is stored when it names a Category or Account that is gone. */
export const useCreateBudget = (onLate?: (late: LateBudget) => void) =>
  useBudgetSave<Budget>(
    (budget, now) => [createBudgetStatement(budget, now)],
    async (client, { id }, pressedAt) =>
      (await budgetNotCreated(client, id, pressedAt))
        ? { kind: 'not-saved' }
        : { kind: 'saved', gone: [] },
    onLate,
  );

/** Saves the Budget the editor changed (`saveBudgetStatements`) and tells what became of it. */
export const useUpdateBudget = (onLate?: (late: LateBudget) => void) =>
  useBudgetSave<BudgetEdit>(
    (budget, now) => saveBudgetStatements(budget, budget.opened ?? budget, now),
    (client, budget) => readBudgetSave(client, budget, budget.opened ?? budget),
    onLate,
  );
export const useArchiveBudget = hooks.useArchive;
export const useUnarchiveBudget = hooks.useUnarchive;
export const useReorderBudgets = hooks.useReorder;

export interface DeleteBudgetInput {
  budgetId: BudgetId;
}

export type DeleteBudgetResult = RowDeleteResult;

export interface UndoDeleteBudgetInput {
  /** The bin item id `useDeleteBudget` returned. */
  itemId: string;
}

/**
 * Deletes a Budget with its Category Limits and clears its Manual and excluded links on Entries in
 * one batch. A Budget has no use guard: the SQL guard holds the write back only if the Budget or
 * one of its limits changed or went after the read (a save that waited, or another tab), and the
 * delete is then planned again, so Recently Deleted gets what the person left.
 */
export function useDeleteBudget(): UseMutationResult<
  DeleteBudgetResult,
  DbError,
  DeleteBudgetInput
> {
  return useRowDelete(
    'budgets',
    'budgetId',
    saveKeys.budgetDelete,
    planDeleteBudget,
    BIN_REFRESH,
    true,
  );
}

/** Undoes a Budget delete while its Recently Deleted item is present; links return where they still fit. */
export function useUndoDeleteBudget(): UseMutationResult<void, DbError, UndoDeleteBudgetInput> {
  return useUndoRowDelete(undoDeleteBudgetStatements, BIN_REFRESH);
}
