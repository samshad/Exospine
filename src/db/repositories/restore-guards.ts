import {
  type AccountId,
  type Entry,
  parseLoanId,
  type RecentlyDeletedItem,
  restoreStamp,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { gated } from './guarded-delete-statements';
import { categoryExists, readUnchanged } from './loan-guards';
import { insertMarkerWhenStatement } from './marker-statements';
import { BIN_EXISTS } from './recently-deleted-row';
import {
  binItemMarker,
  deleteBinItemStatement,
  reinsertRowsStatements,
} from './recently-deleted-statements';
import { loanRowsOf } from './recently-deleted-undo-loans';
import { type SqlFragment, wherePart } from './sql-fragment';

/** Every one of `items` is still in Recently Deleted; looked up by id. */
export const allInBin = (items: readonly RecentlyDeletedItem[]): SqlFragment => ({
  sql: `(SELECT COUNT(*) FROM json_each(?) k CROSS JOIN recently_deleted r ON r.id = k.value) = ?`,
  params: [JSON.stringify(items.map(({ id }) => id)), items.length],
});

/** The Account is there and open; none is never open. */
export const accountOpen = (id: AccountId | null): SqlFragment => ({
  sql: 'EXISTS (SELECT 1 FROM accounts WHERE id = ? AND is_closed = 0)',
  params: [id],
});

/** Every one of these Accounts is there, open or closed. */
export const accountsThere = (ids: readonly AccountId[]): SqlFragment => ({
  sql: `(SELECT COUNT(*) FROM json_each(?) k CROSS JOIN accounts a ON a.id = k.value) = ?`,
  params: [JSON.stringify(ids), ids.length],
});

/** None of these Budgets and Goals is in Recently Deleted: there the person must choose first. */
const noneInBin = (ids: readonly string[]): SqlFragment => ({
  sql: `NOT EXISTS (SELECT 1 FROM recently_deleted
    WHERE item_type IN ('budget', 'goal') AND item_id IN (SELECT value FROM json_each(?)))`,
  params: [JSON.stringify(ids)],
});

/** The Loans of the rows in `items`, each with the guard that holds while it stays as it is. */
export type LoansAsRead = ReadonlyMap<string, SqlFragment>;

/**
 * Read it BEFORE the amounts: any change saved after this then holds the write back. A Loan that
 * is not live never fits.
 */
export async function readLoansOf(
  client: ReadClient,
  items: readonly RecentlyDeletedItem[],
): Promise<LoansAsRead> {
  const ids = [...new Set(loanRowsOf(items).flatMap(({ loanId }) => loanId ?? []))];
  return new Map(
    await Promise.all(
      ids.map(async (loanId): Promise<[string, SqlFragment]> => {
        const id = parseLoanId(loanId);
        const loan = id.ok ? await readUnchanged(client, id.value) : null;
        return [loanId, loan?.unchanged ?? { sql: '0', params: [] }];
      }),
    ),
  );
}

/**
 * Entries and Transfers back from Recently Deleted, all or nothing. The first statement
 * writes the marker of the first item while `fits` holds; the others run only while that marker
 * stands with this stamp and the first item is still in the bin, which leaves it last. Every other
 * write of that marker takes the item out of the bin at once, so both hold inside this write only.
 * A Budget, Goal or Loan that comes back with its Entry stands before it in `items`.
 * `extra` runs before the first item leaves the bin: after that it would never run.
 */
export function guardedBackStatements(
  items: readonly RecentlyDeletedItem[],
  now: UtcMillis,
  fits: SqlFragment,
  extra: readonly Statement[] = [],
): Statement[] {
  const [first, ...others] = items;
  if (first === undefined) return [];
  const markerOf = (item: RecentlyDeletedItem) =>
    binItemMarker(item, restoreStamp(item.deletedAt, now));
  const marker = markerOf(first);
  const begun = wherePart(
    {
      sql: 'EXISTS (SELECT 1 FROM delete_markers WHERE id = ? AND deleted_at = ?)',
      params: [marker.id, marker.deletedAt],
    },
    { sql: BIN_EXISTS, params: [first.id] },
  );
  const rowsBack = (item: RecentlyDeletedItem) =>
    reinsertRowsStatements(item, now).map((statement) => gated(statement, begun));
  return [
    insertMarkerWhenStatement(marker, fits),
    ...rowsBack(first),
    ...others.flatMap((item) => [
      ...rowsBack(item),
      gated(deleteBinItemStatement(item.id), begun),
      insertMarkerWhenStatement(markerOf(item), begun),
    ]),
    ...extra.map((statement) => gated(statement, begun)),
    gated(deleteBinItemStatement(first.id), begun),
  ];
}

/** The Entries of an item: one, both halves of a Transfer, or none for another type. */
export const entriesOf = ({ payload }: RecentlyDeletedItem): readonly Entry[] =>
  payload.type === 'entry' ? [payload.entry] : payload.type === 'transfer' ? payload.halves : [];

/** The Accounts that the Entries of `items` go back to, each once. */
export const accountsOf = (items: readonly RecentlyDeletedItem[]): AccountId[] => [
  ...new Set(items.flatMap(entriesOf).flatMap(({ accountId }) => accountId ?? [])),
];

/** Entries and Transfers: only their Restore or Undo is checked again when it lands. */
export const isLedgerItem = ({ itemType }: RecentlyDeletedItem): boolean =>
  itemType === 'entry' || itemType === 'transfer';

/** What the plan of a Restore knew. */
interface RestoreFacts {
  /** From `readLoansOf`, before the amounts were read. */
  readonly loans: LoansAsRead;
  /** The Budget, Goal or Loan that comes back with the Entry ("Restore both"). */
  readonly linked?: RecentlyDeletedItem | undefined;
  /** The Entry moves to a picked Account: that dialog does not ask about a Budget or Goal. */
  readonly moved?: boolean;
  /** What the waiting Installments lose in the same write, from `withinPlans`. */
  readonly trims?: readonly Statement[];
}

/**
 * The Restore of Entries and Transfers as they come back, written only while the check it rests on
 * still holds: all are in the bin, their Loans are unchanged, their Accounts are open, their
 * Categories were not merged away and no other Budget or Goal of theirs went to Recently Deleted.
 * A Book or Category that an item in the bin uses cannot be deleted, so no guard asks for that.
 */
export function guardedRestoreStatements(
  items: readonly RecentlyDeletedItem[],
  now: UtcMillis,
  { loans, linked, moved = false, trims }: RestoreFacts,
): Statement[] {
  const all = linked === undefined ? items : [linked, ...items];
  const entries = items.flatMap(entriesOf);
  const categories = new Set(
    entries.flatMap(({ categoryId, subcategoryId }) =>
      [categoryId, subcategoryId].flatMap((id) => id ?? []),
    ),
  );
  const loanIds = [...new Set(loanRowsOf(items).flatMap(({ loanId }) => loanId ?? []))];
  // Only an Entry asks about its Budget or Goal, a Transfer never does.
  const links = items.flatMap(({ payload }) =>
    payload.type === 'entry' && !moved
      ? [payload.entry.manualBudgetId, payload.entry.goalId].flatMap((id) => id ?? [])
      : [],
  );
  const fits = wherePart(
    allInBin(all),
    ...accountsOf(items).map(accountOpen),
    ...[...categories].map(categoryExists),
    ...loanIds
      .filter((id) => id !== linked?.itemId)
      .map((id) => loans.get(id) ?? { sql: '0', params: [] }),
    links.length === 0 ? null : noneInBin(links.filter((id) => id !== linked?.itemId)),
  );
  return guardedBackStatements(all, now, fits, trims);
}
