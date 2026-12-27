import { type EntryId, type LoanId, nextStamp, type UtcMillis } from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { insertEntryWhenStatement } from './entries-repository';
import { gated } from './guarded-delete-statements';
import {
  ENTRY_WAS_DELETED,
  entryExists,
  type LoanAsRead,
  notDeleted,
  readUnchanged,
} from './loan-guards';
import { type LoanRows, readLoanRows } from './loan-rows-read';
import { installmentEntry } from './loan-statements';
import type { LoanWithAmounts } from './loan-totals-sql';
import {
  archiveLoanStatements,
  restoredLoan,
  type RestoreLoanInput,
} from './loan-writes-repository';
import { getLoan } from './loans-repository';
import { type SqlFragment, wherePart } from './sql-fragment';

/** A Loan as Archive or Restore finds it. */
export interface LoanSwitchBasis {
  readonly current: LoanWithAmounts;
  readonly rows: LoanRows;
  readonly asRead: LoanAsRead;
}

/** The batch of one Archive or Restore. */
export interface LoanSwitchPlan {
  /** Empty when the Loan is already so. */
  readonly statements: Statement[];
  /** Holds for ever once the batch landed; null when it moves no Installment, so it leaves no proof. */
  readonly proof: SqlFragment | null;
  /** The rows as read do not take this Restore: nothing is written, and it is told as refused. */
  readonly refused?: true;
}

/** Reads the guard first: a change saved during the other reads then holds the write back. */
export async function readLoanSwitch(
  client: ReadClient,
  loanId: LoanId,
): Promise<LoanSwitchBasis | null> {
  const asRead = await readUnchanged(client, loanId);
  const [current, rows] = await Promise.all([
    getLoan(client, loanId),
    readLoanRows(client, loanId),
  ]);
  return asRead === null || current === null ? null : { current, rows, asRead };
}

/** The Loan has the stamp and the state this write gives, so its rows may follow. */
const switched = (
  { current, asRead }: LoanSwitchBasis,
  archived: boolean,
  now: UtcMillis,
): SqlFragment => ({
  sql: 'EXISTS (SELECT 1 FROM loans WHERE id = ? AND ? = updated_at AND is_archived = ?)',
  params: [current.loan.id, nextStamp(now, asRead.updatedAt), archived ? 1 : 0],
});

/** Archive, written only while the Loan and all its Entries are as read. */
export function archiveWhenUnchanged(
  basis: LoanSwitchBasis,
  groupId: string,
  now: UtcMillis,
): LoanSwitchPlan {
  const statements = archiveLoanStatements(basis.current.loan, basis.rows.waiting, groupId, now);
  const update = statements.pop();
  if (update === undefined) return { statements: [], proof: null };
  const landed = switched(basis, true, now);
  return {
    statements: [
      gated(update, basis.asRead.unchanged),
      ...statements.map((statement) => gated(statement, landed)),
    ],
    proof:
      statements.length === 0
        ? null
        : {
            sql: 'EXISTS (SELECT 1 FROM delete_markers WHERE id >= ? AND id < ?)',
            params: [`loan-plan:${groupId}:`, `loan-plan:${groupId};`],
          },
  };
}

/** Restore, the rows it replaces included, written only while the Loan and all its Entries are as read. */
export function restoreWhenUnchanged(
  basis: LoanSwitchBasis,
  input: RestoreLoanInput,
  groupId: string,
  nextId: () => EntryId,
  now: UtcMillis,
): LoanSwitchPlan {
  const next = restoredLoan(basis, input, groupId, now);
  if (next === null) return { statements: [], proof: null };
  if (next === 'refused') return { statements: [], proof: null, refused: true };
  const landed = switched(basis, false, now);
  const entries = next.created.map((one) => installmentEntry(next.loan, nextId(), one, now));
  const [first] = entries;
  return {
    statements: [
      gated(next.update, basis.asRead.unchanged),
      ...next.removed.map((statement) => gated(statement, landed)),
      ...entries.map((entry) =>
        insertEntryWhenStatement(entry, wherePart(landed, notDeleted(entry))),
      ),
    ],
    proof:
      first === undefined
        ? null
        : {
            sql: `(${entryExists(first.id).sql} OR ${ENTRY_WAS_DELETED})`,
            params: [first.id, first.id],
          },
  };
}
