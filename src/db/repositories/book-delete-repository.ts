import {
  type AccountId,
  binItemId,
  type Book,
  type BookId,
  type BookUsage,
  buildDeleteBundle,
  type RecentlyDeletedItem,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { clearDefaultBookStatement, giveBackDefaultBookStatements } from './books-repository';
import { gated, guardedBundleStatements } from './guarded-delete-statements';
import { restoreStatements } from './recently-deleted-restore';
import { joinFragments } from './sql-fragment';
import { countTaxFilings, countUsage, unusedSql } from './usage-repository';

/** Live Entries, Budgets, Loans and Tax Filings on the Book, and Recently Deleted items that name it. */
export async function getBookUsage(client: ReadClient, id: BookId): Promise<BookUsage> {
  const ref = { bookId: id };
  const [usage, taxFilings] = await Promise.all([
    countUsage(client, ref),
    countTaxFilings(client, ref),
  ]);
  return { ...usage, taxFilings };
}

/**
 * One batch: the Book moves to Recently Deleted with its Delete Marker (stamped in SQL
 * `max(now, updated_at + 1)`) and is cleared as any Account's default Book (by the Book, so an
 * Account that picked it a moment ago is cleared too). It writes nothing when the Book is gone,
 * is the Home Book, or is now in use.
 */
export function deleteBookStatements(book: Book, now: UtcMillis, groupId: string): Statement[] {
  const guard = joinFragments(
    [
      { sql: 'EXISTS (SELECT 1 FROM books WHERE id = ? AND is_default = 0)', params: [book.id] },
      unusedSql({ bookId: book.id }, binItemId(groupId, book.id)),
    ],
    ' AND ',
  );
  return guardedBundleStatements(
    buildDeleteBundle([{ type: 'book', book }], now, groupId),
    guard,
    now,
    [gated(clearDefaultBookStatement(book.id, now), guard)],
  );
}

/**
 * Brings the Book back and gives it back to the cleared Accounts that still have no default
 * Book. Restore from Recently Deleted does not give defaults back.
 */
export function undoDeleteBookStatements(
  item: RecentlyDeletedItem,
  clearedAccountIds: readonly AccountId[],
  now: UtcMillis,
): Statement[] {
  const back =
    item.payload.type === 'book'
      ? giveBackDefaultBookStatements(item.payload.book.id, clearedAccountIds, now)
      : [];
  return [...restoreStatements(item, now), ...back];
}
