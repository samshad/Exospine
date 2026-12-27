import type { AccountId, BookId, EntryId, UtcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import { SET_STAMP } from './sql-fragment';

/** An Entry whose Book follows it to the new Account of a close (02 §4.2.4). */
export interface BookMove {
  readonly id: EntryId;
  readonly from: BookId;
  readonly to: BookId;
}

/**
 * Moves one row's Book, only while the row sits on `accountId` in the Book it had, and only into a
 * Book that still exists. Goes before the row's Account statement, so it sees where the row sat.
 */
function rebookStatement(
  book: BookMove,
  accountId: AccountId,
  now: UtcMillis,
  waitingOnly: boolean,
): Statement {
  const waiting = waitingOnly ? " AND status = 'scheduled'" : '';
  return {
    sql: `UPDATE entries SET book_id = ?, ${SET_STAMP}
      WHERE id = ? AND account_id = ? AND book_id = ?${waiting}
        AND EXISTS (SELECT 1 FROM books WHERE id = ?)`,
    params: [book.to, now, book.id, accountId, book.from, book.to],
  };
}

/**
 * Moves one row from Account `from` to `to`, only while it sits on `from`, with its Book first when
 * that follows. The close moves only a row that still waits (`waitingOnly`); its Undo moves any.
 */
export function moveRowStatements(
  id: EntryId,
  { from, to }: { readonly from: AccountId; readonly to: AccountId },
  book: BookMove | undefined,
  now: UtcMillis,
  waitingOnly: boolean,
): Statement[] {
  const waiting = waitingOnly ? " AND status = 'scheduled'" : '';
  return [
    ...(book === undefined ? [] : [rebookStatement(book, from, now, waitingOnly)]),
    {
      sql: `UPDATE entries SET account_id = ?, ${SET_STAMP}
        WHERE id = ? AND account_id = ?${waiting}`,
      params: [to, now, id, from],
    },
  ];
}
