import {
  type CategoryId,
  type Entry,
  type EntryId,
  type LoanId,
  type UtcMillis,
  utcMillis,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { placeholders, POSTED, type SqlFragment, wherePart } from './sql-fragment';

/** An Entry and the stamp it carried when it was read. */
export interface StampedEntry {
  readonly id: EntryId;
  readonly updatedAt: UtcMillis;
}

/** True for an Entry (`?` is its id) that was written and removed since, also when it was put back. */
export const ENTRY_WAS_DELETED =
  "EXISTS (SELECT 1 FROM delete_markers WHERE table_name = 'entries' AND row_id = ?)";

/** A new Entry with this id was never written and removed since, so a late write adds nothing. */
export const notDeleted = ({ id }: Pick<StampedEntry, 'id'>): SqlFragment => ({
  sql: `NOT ${ENTRY_WAS_DELETED}`,
  params: [id],
});

/**
 * No Delete Marker of this row at or after its stamp. For a row whose id is worked out, and so may
 * be used again after an Undo: a later payment has a later stamp, the old write does not.
 */
export const notDeletedSince = ({ id, updatedAt }: StampedEntry): SqlFragment => ({
  sql: `NOT EXISTS (SELECT 1 FROM delete_markers
      WHERE table_name = 'entries' AND row_id = ? AND deleted_at >= ?)`,
  params: [id, updatedAt],
});

/** The time of the newest Delete Marker of each of these Entry ids that has one. */
export async function readMarkerTimes(
  client: ReadClient,
  ids: readonly EntryId[],
): Promise<Map<string, UtcMillis>> {
  if (ids.length === 0) return new Map();
  const rows = await client.query<{ row_id: string; deleted_at: number }>(
    `SELECT row_id, MAX(deleted_at) AS deleted_at FROM delete_markers
     WHERE table_name = 'entries' AND row_id IN (${placeholders(ids.length)})
     GROUP BY row_id`,
    [...ids],
  );
  return new Map(rows.map((row) => [row.row_id, utcMillis(row.deleted_at)]));
}

/**
 * This very row is stored. A worked-out id can be another write's, also with the same time (a slow
 * clock), so the amount and interest count too.
 */
export const entryStandsAs = ({
  id,
  createdAt,
  amount,
  loanInterestAmount,
}: Entry): SqlFragment => ({
  sql: `EXISTS (SELECT 1 FROM entries WHERE id = ? AND created_at = ?
      AND ? = amount AND loan_interest_amount IS ?)`,
  params: [id, createdAt, amount, loanInterestAmount],
});

/** The Entry is there, whatever its stamp. `of` is SQL that gives its id: a `?` or a column. */
export const entryExistsFor = (of: SqlFragment): SqlFragment => ({
  sql: `EXISTS (SELECT 1 FROM entries WHERE id = ${of.sql})`,
  params: of.params,
});

/** {@link entryExistsFor} a known id. */
export const entryExists = (id: EntryId): SqlFragment => entryExistsFor({ sql: '?', params: [id] });

/** The Entry was written: it is there, or was and has its Delete Marker. */
export const entryLanded = (id: EntryId): SqlFragment => ({
  sql: `${entryExists(id).sql}
      OR ${ENTRY_WAS_DELETED}`,
  params: [id, id],
});

/**
 * An Installment that is gone was paid: a payment of its Loan was made at the very time its Delete
 * Marker carries. `posted`, because a Loan edit removes Installments too, and those it writes in
 * their place have that time as well. `created_at`, because a later edit of the payment changes
 * `updated_at`. False for a paid one when the device clock was behind at the payment, or when the
 * payment was deleted since.
 */
export const installmentWasPaid = (loanId: LoanId, id: EntryId): SqlFragment => ({
  sql: `EXISTS (SELECT 1 FROM delete_markers m CROSS JOIN entries p
      ON p.loan_id = ? AND p.kind = 'loan-payment' AND p.${POSTED}
        AND p.created_at = m.deleted_at
      WHERE m.table_name = 'entries' AND m.row_id = ?)`,
  params: [loanId, id],
});

/** The Loan is there; never true for an Entry's empty `loanId`. */
export const loanExists = (id: string | null): SqlFragment => ({
  sql: 'EXISTS (SELECT 1 FROM loans WHERE id = ?)',
  params: [id],
});

/** Whether a guard holds now. */
export async function holds(client: ReadClient, { sql, params }: SqlFragment): Promise<boolean> {
  const rows = await client.query<{ n: number }>(`SELECT ${sql} AS n`, [...params]);
  return rows[0]?.n === 1;
}

/** The Category is there, also when it is archived; not when it is in Recently Deleted. */
export const categoryExists = (id: CategoryId): SqlFragment => ({
  sql: 'EXISTS (SELECT 1 FROM categories WHERE id = ?)',
  params: [id],
});

/**
 * Every Entry of `stamps` (`{id: stamp}` as JSON, `count` of them) is there with that stamp.
 * `CROSS JOIN` keeps the list as the outer loop, so each Entry is looked up by its id and the
 * other Entries are never read.
 */
const stampsHold = (stamps: string, count: number): SqlFragment => ({
  sql: `(SELECT COUNT(*) FROM json_each(?) k CROSS JOIN entries e
      ON e.id = k.key AND k.value = e.updated_at) = ?`,
  params: [stamps, count],
});

/** `{id: stamp}` of `rows` as JSON. */
const stampsJson = (rows: readonly StampedEntry[]): string =>
  JSON.stringify(Object.fromEntries(rows.map((row) => [row.id, row.updatedAt])));

/** Every one of `rows` is there with the stamp it was read with. */
export const asRead = (rows: readonly StampedEntry[]): SqlFragment =>
  stampsHold(stampsJson(rows), rows.length);

/**
 * The Loan has no stored Entry besides `rows`, each with the stamp it was read with. It stays true
 * while a batch removes those rows one by one. `NOT IN` reads the list once, not once per Entry.
 */
export const noOtherRow = (loanId: LoanId, rows: readonly StampedEntry[]): SqlFragment => ({
  sql: `NOT EXISTS (SELECT 1 FROM entries WHERE loan_id = ?
      AND (id, updated_at) NOT IN (SELECT k.key, k.value FROM json_each(?) k))`,
  params: [loanId, stampsJson(rows)],
});

/** None of these Entries is there; looked up by id, as in {@link asRead}. */
export function allGone(ids: readonly EntryId[]): SqlFragment {
  return {
    sql: `NOT EXISTS (SELECT 1 FROM json_each(?) k CROSS JOIN entries e ON e.id = k.value)`,
    params: [JSON.stringify(ids)],
  };
}

/** None of these Loans is stored; one in Recently Deleted is not. */
export const allLoansGone = (ids: readonly string[]): SqlFragment => ({
  sql: `NOT EXISTS (SELECT 1 FROM json_each(?) k CROSS JOIN loans l ON l.id = k.value)`,
  params: [JSON.stringify(ids)],
});

const stampList = (rows: readonly StampedEntry[]): string =>
  JSON.stringify(rows.map((row) => [row.id, row.updatedAt]).sort());

/** The same Entries, each with the same stamp, in any order. */
export const sameStamps = (a: readonly StampedEntry[], b: readonly StampedEntry[]): boolean =>
  stampList(a) === stampList(b);

/** The Loan has this stamp, its Entries are `count` in all, and `rows` holds for them. */
const loanHolds = (
  loanId: LoanId,
  updatedAt: number,
  rows: SqlFragment,
  count: number,
): SqlFragment =>
  wherePart(
    {
      sql: 'EXISTS (SELECT 1 FROM loans WHERE id = ? AND ? = updated_at)',
      params: [loanId, updatedAt],
    },
    rows,
    { sql: '(SELECT COUNT(*) FROM entries WHERE loan_id = ?) = ?', params: [loanId, count] },
  );

/** The guard of {@link readUnchanged} from known values, without a read: the Loan has just `rows`. */
export const loanStandsAs = (
  loanId: LoanId,
  updatedAt: UtcMillis,
  rows: readonly StampedEntry[],
): SqlFragment => loanHolds(loanId, updatedAt, asRead(rows), rows.length);

/** A Loan as it stands now: the guard that holds while it stays so, and its Entries. */
export interface LoanAsRead {
  readonly unchanged: SqlFragment;
  /** `{id: stamp}` of all its Entries as JSON: a later read finds them by id, without a scan. */
  readonly stamps: string;
  /** The Loan's own times. */
  readonly createdAt: UtcMillis;
  readonly updatedAt: UtcMillis;
}

/**
 * The guard "this Loan and all its Entries are as they are now", or null when the Loan is gone.
 * Read it BEFORE what a plan rests on: any change saved after that, a kept one too, then holds the
 * planned write back.
 */
export async function readUnchanged(
  client: ReadClient,
  loanId: LoanId,
): Promise<LoanAsRead | null> {
  const [loan] = await client.query<{
    created_at: number;
    updated_at: number;
    n: number;
    stamps: string;
  }>(
    `SELECT l.created_at, l.updated_at, COUNT(e.id) AS n,
       json_group_object(e.id, e.updated_at) FILTER (WHERE e.id IS NOT NULL) AS stamps
     FROM loans l LEFT JOIN entries e ON e.loan_id = l.id
     WHERE l.id = ? GROUP BY l.id`,
    [loanId],
  );
  if (loan === undefined) return null;
  return {
    unchanged: loanHolds(loanId, loan.updated_at, stampsHold(loan.stamps, loan.n), loan.n),
    stamps: loan.stamps,
    createdAt: utcMillis(loan.created_at),
    updatedAt: utcMillis(loan.updated_at),
  };
}
