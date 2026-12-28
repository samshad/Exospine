import {
  checkLoanUndo,
  type Entry,
  type EntryId,
  err,
  type LoanId,
  type LoanUndo,
  type LoanUndoRefusal,
  ok,
  restoreStamp,
  type Result,
  undoWithinPlan,
  type UtcMillis,
  utcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { deleteStampedEntryStatement } from './bulk-statements';
import { getEntry, insertEntryWhenStatement } from './entries-repository';
import { gated } from './guarded-delete-statements';
import { changesWhileAsRead } from './loan-action-core';
import { allGone, asRead, loanExists } from './loan-guards';
import { guardedMarkerStatement, markerStands } from './marker-statements';
import { liveLoan } from './restore-plan-trim';
import { getLiveStamps } from './selection-rows';
import { placeholders, SET_STAMP, type SqlFragment, wherePart } from './sql-fragment';

interface MarkerRow extends Record<string, string | number | null> {
  row_id: string;
  deleted_at: number;
}

/** The stored stamp of each id, or null when the row is not there, in the order of `ids`. */
async function readStamps(
  client: ReadClient,
  ids: readonly EntryId[],
): Promise<({ id: EntryId; updatedAt: UtcMillis } | null)[]> {
  if (ids.length === 0) return [];
  const stamps = await getLiveStamps(client, ids);
  return ids.map((id) => {
    const at = stamps.get(id);
    return at === undefined ? null : { id, updatedAt: utcMillis(at) };
  });
}

/** When each removed row's newest Delete Marker was stamped (a restored row must beat it, 02 §4.12.4). */
async function readMarkerTimes(
  client: ReadClient,
  ids: readonly EntryId[],
): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const rows = await client.query<MarkerRow>(
    `SELECT row_id, MAX(deleted_at) AS deleted_at FROM delete_markers
     WHERE table_name = 'entries' AND row_id IN (${placeholders(ids.length)})
     GROUP BY row_id`,
    [...ids],
  );
  return new Map(rows.map((row) => [row.row_id, row.deleted_at]));
}

/** The Entry rows an Undo puts back, in the order `LoanUndo.before` holds them. */
function restoredRows(undo: LoanUndo): { changed: Entry[]; removed: Entry[] } {
  return {
    changed: undo.before.slice(0, undo.changed.length),
    removed: undo.before.slice(undo.changed.length),
  };
}

/**
 * Puts changed Installments back to their amounts, interest and Categories, and removed ones back stamped after their
 * Delete Marker. The caller adds the guard of its own Undo to each (see `gated`).
 */
export async function installmentsBackStatements(
  client: ReadClient,
  undo: LoanUndo,
  now: UtcMillis,
): Promise<Statement[]> {
  const { changed, removed } = restoredRows(undo);
  const markers = await readMarkerTimes(client, undo.removed);
  return [
    ...undo.changed.map(({ id, updatedAt }, index) => {
      const before = changed[index];
      if (before === undefined) throw new Error('An Undo lacks the amount to put back');
      const { amount, loanInterestAmount, categoryId, subcategoryId } = before;
      return {
        sql: `UPDATE entries SET amount = ?, loan_interest_amount = ?, category_id = ?,
            subcategory_id = ?, ${SET_STAMP} WHERE id = ? AND ? = updated_at`,
        params: [amount, loanInterestAmount, categoryId, subcategoryId, now, id, updatedAt],
      };
    }),
    ...removed.map((row) => {
      const markedAt = markers.get(row.id) ?? row.updatedAt;
      return insertEntryWhenStatement(
        { ...row, updatedAt: restoreStamp(utcMillis(markedAt), now) },
        {
          sql: `NOT EXISTS (SELECT 1 FROM delete_markers
            WHERE table_name = 'entries' AND row_id = ? AND deleted_at > ?)`,
          params: [row.id, markedAt],
        },
      );
    }),
  ];
}

/** What an Undo writes so that its Loan asks for no more than is left (`undoWithinPlan`). */
async function withinStoredPlan(
  client: ReadClient,
  loanId: LoanId | null,
  undo: LoanUndo,
  groupId: string,
  now: UtcMillis,
): Promise<{ back: LoanUndo; trims: Statement[]; beside: Entry[] }> {
  const stored = loanId === null ? null : await liveLoan(client, loanId);
  if (stored === null) return { back: undo, trims: [], beside: [] };
  const { back, trims } = undoWithinPlan(stored.loan, stored.rows, undo);
  const live = new Map(stored.rows.map((row) => [row.id, row]));
  const ofUndo = new Set<string>(undo.changed.map(({ id }) => id));
  return {
    back,
    trims: changesWhileAsRead(stored.loan, live, trims, groupId, now),
    // Rows only the trim touches: the Undo's own guard holds them too.
    beside: stored.rows.filter(({ id }) => !ofUndo.has(id) && trims.some((trim) => trim.id === id)),
  };
}

const undoMarkerId = (groupId: string, id: EntryId) => `loan-undo:${groupId}:entries:${id}`;

/** This very Undo took its first row away: the marker of that, which is never removed, stands. */
const undoBegun = (groupId: string, first: EntryId): SqlFragment =>
  markerStands(undoMarkerId(groupId, first));

/**
 * Undo of one Loan action (stories 88, 89): refuses when what it made is gone (`already-undone`) or
 * a row moved on since (`changed`); else one transaction's statements that remove the rows it made
 * (each with a Delete Marker `loan-undo:<group>:entries:<id>`), put changed Installments back to
 * their amounts, and put removed ones back stamped after their Delete Marker.
 *
 * After a later action the plan can have no room for all of that: then the last Installments give
 * way, in the same write.
 *
 * All of it or nothing: the first marker is written only while every row it changes is as it was
 * read, every removed one is still gone and the Loan is there; the rest only once that stands. Sent
 * again after it was written, it changes nothing, also when a restored row was paid since.
 */
export async function undoLoanAction(
  client: ReadClient,
  undo: LoanUndo,
  groupId: string,
  now: UtcMillis,
): Promise<Result<Statement[], LoanUndoRefusal>> {
  const ids = [...undo.created, ...undo.changed].map(({ id }) => id);
  const current = await readStamps(client, [...ids, ...undo.removed]);
  const refusal = checkLoanUndo(undo, current);
  if (refusal !== null) return err(refusal);
  const [first] = undo.created;
  if (first === undefined) return err('changed');
  // From the row being undone: Lend or Borrow more leaves `before` empty.
  const loanId = ((await getEntry(client, first.id))?.loanId ?? null) as LoanId | null;
  const planned = await withinStoredPlan(client, loanId, undo, groupId, now);
  const back = await installmentsBackStatements(client, planned.back, now);
  const intact = wherePart(
    asRead([...undo.created, ...undo.changed, ...planned.beside]),
    allGone(undo.removed),
    loanId === null ? null : loanExists(loanId),
  );
  const begun = undoBegun(groupId, first.id);
  return ok([
    ...undo.created.flatMap(({ id, updatedAt }) => [
      gated(
        guardedMarkerStatement(
          { id: undoMarkerId(groupId, id), tableName: 'entries', rowId: id },
          now,
          'FROM entries WHERE id = ? AND ? = updated_at',
          [id, updatedAt],
        ),
        id === first.id ? intact : begun,
      ),
      gated(deleteStampedEntryStatement(id, updatedAt), begun),
    ]),
    ...[...back, ...planned.trims].map((statement) => gated(statement, begun)),
  ]);
}

/** After the write of an Undo: true when it was written, also when its Loan changed again since. */
export async function undoLanded(
  client: ReadClient,
  { created }: Pick<LoanUndo, 'created'>,
  groupId: string,
): Promise<boolean> {
  const [first] = created;
  if (first === undefined) return false;
  const { sql, params } = undoBegun(groupId, first.id);
  const rows = await client.query<{ n: number }>(`SELECT ${sql} AS n`, [...params]);
  return rows[0]?.n === 1;
}
