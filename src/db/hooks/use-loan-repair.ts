import type { DoubledChoice, LoanId, UtcMillis } from '@/domain';
import { skipToken, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';

import type { DbError, ReadClient } from '../client/db-client';
import {
  type LoanRepairUndo,
  loanRepairUndoState,
  planLoanRepair,
  planLoanRepairUndo,
  readLoanRepair,
  type RepairLoanInput,
  sameOption,
} from '../repositories/loan-repair-repository';
import { saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import { queryKeys } from './query-keys';
import { useReadThenWrite } from './read-then-write';
import { useLoanRead } from './use-loans';
import {
  type LateRemoval,
  type Removal,
  type RemovalResult,
  useRemovalPress,
} from './use-removal-press';

/**
 * The ways out of one doubled Loan, for `useRepairLoan`; `null` data means it is not doubled, and
 * the kind `none` that nothing is safe to remove. Off while `id` is null.
 */
export const useLoanRepairChoice = (id: LoanId | null): UseQueryResult<DoubledChoice | null> =>
  useLoanRead(
    id === null ? [...queryKeys.loans, null, 'repair'] : queryKeys.loanRepair(id),
    id === null ? skipToken : async (client) => (await readLoanRepair(client, id))?.choice ?? null,
    true,
  );

/** What the Undo of a written press needs. */
interface LoanRepairFacts {
  readonly undo: LoanRepairUndo;
}

/** `written`, with what its Undo needs, or why nothing was written. */
export type LoanRepairResult = RemovalResult<LoanRepairFacts>;

/** What became of a press the Save Tracker kept. `unchecked`: the check of it has failed three times. */
export type LateLoanRepair = LateRemoval<LoanRepairFacts>;

const REPAIR: Removal<RepairLoanInput, LoanRepairFacts> = {
  keyOf: ({ loanId }) => saveKeys.loanRepair(loanId),
  isSame: (a, b) => a.loanId === b.loanId && sameOption(a.seen, b.seen),
  plan: async (client, input, groupId, now) => {
    const plan = await planLoanRepair(client, input, groupId, now);
    return plan.kind === 'write' ? { ...plan, facts: { undo: plan.undo } } : plan;
  },
};

/**
 * The press that removes one of two sets of Installments (`useRemovalPress`). Offer the Undo only
 * once the result is `written`.
 */
export const useRepairLoan = (
  onLate?: (result: LateLoanRepair) => void,
): UseMutationResult<LoanRepairResult, DbError, RepairLoanInput> => useRemovalPress(REPAIR, onLate);

/** `changed` is final. `not-saved`: nothing was written and nothing changed, so it can be tried again. */
export interface LoanRepairUndoResult {
  readonly kind: 'undone' | 'changed' | 'not-saved';
}

/** What became of an Undo the Save Tracker kept. `unchecked`: the check of it has failed three times. */
export type LateLoanRepairUndo = LoanRepairUndoResult | { readonly kind: 'unchecked' };

async function planUndo(client: ReadClient, undo: LoanRepairUndo, now: UtcMillis) {
  try {
    return await planLoanRepairUndo(client, undo, now);
  } catch (error) {
    // The rows may have left Recently Deleted after the plan looked: that is an answer, no failure.
    const state = await loanRepairUndoState(client, undo);
    if (state === 'waiting') throw error;
    return { kind: state };
  }
}

/**
 * The Undo of `useRepairLoan`, only while all is as that press left it. It is never planned again:
 * a Loan that changed since stays as it is. `onLate` hears what became of one the Save Tracker kept.
 */
export function useUndoLoanRepair(
  onLate?: (result: LateLoanRepairUndo) => void,
): UseMutationResult<LoanRepairUndoResult, DbError, LoanRepairUndo> {
  return useReadThenWrite<LoanRepairUndo, LoanRepairUndoResult>(
    async (client, undo, now) => {
      const key = saveKeys.recentlyDeletedGroup(undo.groupId);
      const plan = await planUndo(client, undo, now);
      return plan.kind === 'write'
        ? { key, statements: [...plan.statements], result: { kind: 'undone' } }
        : { key, statements: [], result: plan };
    },
    BIN_REFRESH,
    async (client, undo, _result, { again, notWritten }) => {
      const state = await again(() => loanRepairUndoState(client, undo));
      if (state === 'undone') return { kind: state };
      notWritten();
      return { kind: state === 'waiting' ? 'not-saved' : state };
    },
    // Always given, as in `useRemovalPress`.
    (result) => onLate?.(result),
    () => onLate?.({ kind: 'unchecked' }),
  );
}
