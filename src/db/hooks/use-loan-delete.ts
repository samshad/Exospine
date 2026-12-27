import { binItemId, type EntryId, type LoanId } from '@/domain';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient } from '../client/db-client';
import {
  checkLoanDelete,
  deleteLoanStatements,
  listUnusedLoanEntries,
} from '../repositories/loan-delete-repository';
import { listFinancedStartIds } from '../repositories/loans-repository';
import { restoreStatements } from '../repositories/recently-deleted-restore';
import type { UsageCount } from '../repositories/usage-repository';
import { neverDeleted, unchangedSinceNow } from '../repositories/guarded-delete-statements';
import { saveKeys } from '../save/save-keys';
import { newId } from '@/shared/lib/new-id';
import { askFiledReturn } from './ask-filed-return';
import { BIN_REFRESH } from './bin-refresh';
import { useDatabase } from './database-context';
import { type FiledQuestionPort, useFiledQuestion } from './filed-question-port';
import { goneWrite, type GoneResult, voidWrite } from './planned-write';
import { useGuardedDelete, useUndoRowDelete } from './read-then-write';

export interface DeleteLoanInput {
  loanId: LoanId;
}

/** A delete the guard refused (with the use to show) or found already gone (nothing written), or the item to Undo. */
export type DeleteLoanResult =
  { kind: 'refused'; usage: UsageCount } | { kind: 'deleted'; itemId: string } | GoneResult;

export interface UndoDeleteLoanInput {
  /** The bin item id `useDeleteLoan` returned. */
  itemId: string;
}

/**
 * "Change a filed return?" for a Loan delete whose start row has tax in a filed period (ADR 0056),
 * asked once, before the first try. A delete that would be refused asks nothing. Writes nothing.
 */
async function askBeforeDelete(
  client: ReadClient,
  ask: FiledQuestionPort,
  loanId: LoanId,
  opener: Element | null,
): Promise<void> {
  const nothing = voidWrite(saveKeys.loanDelete(loanId), []);
  await askFiledReturn(
    client,
    ask,
    async () => {
      if ((await checkLoanDelete(client, loanId)).kind !== 'allowed') return nothing;
      const before = await listUnusedLoanEntries(client, loanId);
      const financed = { before: await listFinancedStartIds(client), after: new Set<EntryId>() };
      return { ...nothing, filed: { verb: 'delete', before, after: [], total: 1, financed } };
    },
    opener,
  );
}

/**
 * Deletes a Loan that is unused (story 93, ADR 0017): it moves to Recently Deleted with its first
 * Principal row and waiting Installments as one item. A Loan with any other live row, or named by
 * a Recently Deleted item other than its own Entries, is refused. The same guard in SQL holds the write back if something
 * starts using the Loan after the read, the Loan is edited, or a waiting row is added or changed; the delete then plans
 * once more, also when the Save Tracker kept it, and refuses with the use or takes all the rows.
 */
export function useDeleteLoan(): UseMutationResult<DeleteLoanResult, DbError, DeleteLoanInput> {
  const { client } = useDatabase();
  const ask = useFiledQuestion();
  const remove = useGuardedDelete<DeleteLoanInput, DeleteLoanResult>(
    async (client, { loanId }, now) => {
      const key = saveKeys.loanDelete(loanId);
      const unchanged = await unchangedSinceNow(client, 'loans', loanId);
      const checked = await checkLoanDelete(client, loanId);
      if (checked.kind === 'gone') return goneWrite(key);
      if (checked.kind === 'refused') {
        return { key, statements: [], result: { kind: 'refused', usage: checked.usage } };
      }
      const groupId = newId();
      return {
        key,
        statements: deleteLoanStatements(
          checked.loan,
          await listUnusedLoanEntries(client, loanId),
          now,
          groupId,
          unchanged,
        ),
        result: { kind: 'deleted', itemId: binItemId(groupId, loanId) },
      };
    },
    (client, { loanId }, result) =>
      result.kind === 'deleted'
        ? neverDeleted(client, 'loans', loanId, result.itemId)
        : Promise.resolve(false),
    BIN_REFRESH,
    true,
  );
  return useMutation({
    mutationFn: async (input: DeleteLoanInput) => {
      // Before any `await`: a button that saves is disabled by the next redraw, and drops it.
      const focused = document.activeElement;
      const opener = focused === document.body ? null : focused;
      await askBeforeDelete(client, ask, input.loanId, opener);
      return remove.mutateAsync(input);
    },
  });
}

/** Undoes a Loan delete while its Recently Deleted item is present: the Loan comes back with its rows. */
export function useUndoDeleteLoan(): UseMutationResult<void, DbError, UndoDeleteLoanInput> {
  return useUndoRowDelete(restoreStatements, BIN_REFRESH);
}
