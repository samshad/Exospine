import type { Entry, ItemPayload, UtcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import { loanSnapshot } from './loan-row';
import {
  reinsertRowWithEntriesStatements,
  removeRowWithEntriesStatements,
} from './recently-deleted-row-statements';

type LoanPayload = Extract<ItemPayload, { type: 'loan' }>;

/** Removes the Loan row, then its first Principal row and waiting Installments (`removeEntry` makes the delete). */
export function removeLoanRowsStatements(
  payload: LoanPayload,
  removeEntry: (id: string) => Statement,
): Statement[] {
  return removeRowWithEntriesStatements('loans', payload.loan.id, payload.entries, removeEntry);
}

/** Puts a Loan back: the row, then each of its rows as stored (`insertEntry` makes the guarded insert). */
export function reinsertLoanRowsStatements(
  payload: LoanPayload,
  itemId: string,
  updatedAt: UtcMillis,
  insertEntry: (entry: Entry) => Statement,
): Statement[] {
  return reinsertRowWithEntriesStatements(
    'loans',
    loanSnapshot(payload.loan),
    payload.entries,
    itemId,
    updatedAt,
    insertEntry,
  );
}
