import {
  type Entry,
  type EntryId,
  type LoanId,
  type LoanUndo,
  loanUndoOf,
  trimmedInstallments,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { changesWhileAsRead } from './loan-action-core';
import { listUnusedLoanEntries } from './loan-delete-repository';
import { holds, loanStandsAs, readUnchanged } from './loan-guards';
import { installmentsBackStatements } from './loan-undo-repository';
import { getLoan } from './loans-repository';
import type { UndoGroupExtra } from './recently-deleted-undo-group';
import { type SqlFragment, wherePart } from './sql-fragment';

/** What the Undo of a delete needs to give one Loan its trimmed Installments back. */
export interface PlanTrim {
  /** Holds while the Loan is just as the delete left it and all it deleted can still come back. */
  readonly stands: SqlFragment;
  readonly undo: LoanUndo;
}

/** The trim of the payment plans in one delete: its statements, and one record per trimmed Loan. */
export interface PlanTrims {
  readonly statements: readonly Statement[];
  readonly trims: readonly PlanTrim[];
}

/** The Loans that lose a Posted lend or borrow more row: only these can have too much waiting. */
const loansLosingPrincipal = (deleted: readonly Entry[]): LoanId[] => [
  ...new Set(
    deleted.flatMap((row) =>
      row.kind === 'loan-principal' && row.status === 'posted' && row.loanId !== null
        ? [row.loanId as LoanId]
        : [],
    ),
  ),
];

/** Whether a delete of these rows can take a part from a payment plan. */
export const takesFromPlan = (deleted: readonly Entry[]): boolean =>
  loansLosingPrincipal(deleted).length > 0;

/** All of these Entries are in Recently Deleted from the delete action `groupId`: none was deleted forever. */
const deletedTogether = (groupId: string, ids: readonly EntryId[]): SqlFragment => ({
  sql: `(SELECT COUNT(*) FROM recently_deleted
    WHERE group_id = ? AND item_id IN (SELECT value FROM json_each(?))) = ?`,
  params: [groupId, JSON.stringify(ids), ids.length],
});

async function trimOneLoan(
  client: ReadClient,
  loanId: LoanId,
  gone: ReadonlySet<string>,
  groupId: string,
  now: UtcMillis,
): Promise<PlanTrims> {
  // Read first: a change saved after this then keeps the Undo from touching the plan.
  const asItIs = await readUnchanged(client, loanId);
  const [current, stored] = await Promise.all([
    getLoan(client, loanId),
    listUnusedLoanEntries(client, loanId),
  ]);
  if (asItIs === null || current === null) return { statements: [], trims: [] };
  // Of two Installments due on one day, the later written one is trimmed first.
  const before = [...stored].sort((a, b) => a.createdAt - b.createdAt);
  const after = before.filter((row) => !gone.has(row.id));
  const changes = trimmedInstallments(current.loan, before, after);
  if (changes.length === 0) return { statements: [], trims: [] };
  const byId = new Map(after.map((row) => [row.id, row]));
  const touched = (removed: boolean) =>
    changes.flatMap(({ id, amount }) =>
      (amount === null) === removed ? (byId.get(id) ?? []) : [],
    );
  const undo = loanUndoOf(
    { created: [], changedBefore: touched(false), removed: touched(true) },
    now,
  );
  const takenOut = new Set(undo.removed);
  const stamps = new Map(undo.changed.map((row) => [row.id, row]));
  const left = after.flatMap((row) => (takenOut.has(row.id) ? [] : [stamps.get(row.id) ?? row]));
  const deleted = before.flatMap(({ id }) => (gone.has(id) ? [id] : []));
  const stands = wherePart(
    loanStandsAs(loanId, asItIs.updatedAt, left),
    deletedTogether(groupId, deleted),
  );
  return {
    statements: changesWhileAsRead(current.loan, byId, changes, groupId, now),
    trims: [{ stands, undo }],
  };
}

/**
 * What a delete of `deleted` takes from the payment plans, for the same batch: the part of the
 * plan that stood for a deleted lend or borrow more row (#663). Without such a row it reads
 * nothing. An Installment that changed after this read stays as it is.
 */
export async function planTrimStatements(
  client: ReadClient,
  deleted: readonly Entry[],
  groupId: string,
  now: UtcMillis,
): Promise<PlanTrims> {
  const gone = new Set<string>(deleted.map((row) => row.id));
  const perLoan = await Promise.all(
    loansLosingPrincipal(deleted).map((loanId) => trimOneLoan(client, loanId, gone, groupId, now)),
  );
  return {
    statements: perLoan.flatMap(({ statements }) => statements),
    trims: perLoan.flatMap(({ trims }) => trims),
  };
}

/**
 * What the Undo of a delete brings back beside its rows: the trimmed Installments of each Loan
 * that did not change since. The plan of any other Loan stays as it is, never half of it.
 */
export async function trimsBack(
  client: ReadClient,
  trims: readonly PlanTrim[],
  now: UtcMillis,
): Promise<UndoGroupExtra | undefined> {
  const asked = await Promise.all(
    trims.map(async (trim) => ((await holds(client, trim.stands)) ? [trim] : [])),
  );
  const standing = asked.flat();
  if (standing.length === 0) return undefined;
  const statements = await Promise.all(
    standing.map(({ undo }) => installmentsBackStatements(client, undo, now)),
  );
  return {
    guard: wherePart(...standing.map(({ stands }) => stands)),
    statements: statements.flat(),
  };
}
