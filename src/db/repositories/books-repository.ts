import {
  type AccountId,
  type Book,
  BOOK_KINDS,
  type BookId,
  type BookKind,
  bySortOrder,
  oneOf,
  parseBookId,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, SqlValue, Statement } from '../client/db-client';
import { placeholders, SET_STAMP } from './sql-fragment';
import { BOOK_COLUMNS } from './table-columns';

interface BookRow extends Record<string, SqlValue> {
  id: string;
  name: string;
  kind: string;
  colour: number | null;
  icon: string | null;
  sort_order: number;
  is_default: number;
  is_archived: number;
}

function toKind(kind: string): BookKind {
  return oneOf(BOOK_KINDS, kind) ?? 'unknown';
}

export async function listBooks(client: ReadClient): Promise<Book[]> {
  const rows = await client.query<BookRow>(
    `SELECT id, name, kind, colour, icon, sort_order, is_default, is_archived
     FROM books`,
  );
  const books = rows.flatMap((row): Book[] => {
    const id = parseBookId(row.id);
    if (!id.ok) return [];
    return [
      {
        id: id.value,
        name: row.name,
        kind: toKind(row.kind),
        colour: row.colour,
        icon: row.icon,
        sortOrder: row.sort_order,
        isDefault: row.is_default === 1,
        isArchived: row.is_archived === 1,
      },
    ];
  });
  return books.sort(bySortOrder);
}

/** Adds a Business Book; `now` is its created and updated time. */
export function createBookStatement(book: Book, now: UtcMillis): Statement {
  return {
    sql: `INSERT INTO books (${BOOK_COLUMNS.join(', ')})
      VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
    params: [book.id, book.name, book.kind, book.colour, book.icon, book.sortOrder, now, now],
  };
}

/** Renames or recolours a Book; Home never changes. */
export function updateBookStatement(book: Book, now: UtcMillis): Statement {
  return {
    sql: `UPDATE books SET name = ?, colour = ?, ${SET_STAMP}
      WHERE id = ? AND is_default = 0`,
    params: [book.name, book.colour, now, book.id],
  };
}

/**
 * Archives the Book and clears it as any Account's default Book, in one batch.
 * Clearing goes by the Book, not a list, so an Account that picked it a moment ago
 * cannot be left pointing at an archived Book.
 */
export function archiveBookStatements(bookId: BookId, now: UtcMillis): Statement[] {
  return [
    {
      sql: `UPDATE books SET is_archived = 1, ${SET_STAMP}
        WHERE id = ? AND is_default = 0`,
      params: [now, bookId],
    },
    clearDefaultBookStatement(bookId, now),
  ];
}

/** Clears the Book as any Account's default Book; goes by the Book, so no Account is missed. */
export function clearDefaultBookStatement(bookId: BookId, now: UtcMillis): Statement {
  return {
    sql: `UPDATE accounts SET default_book_id = NULL, ${SET_STAMP}
      WHERE default_book_id = ?`,
    params: [now, bookId],
  };
}

/** Gives the Book back to the cleared Accounts that still have no default Book, while the Book exists. */
export function giveBackDefaultBookStatements(
  bookId: BookId,
  clearedAccountIds: readonly AccountId[],
  now: UtcMillis,
): Statement[] {
  if (clearedAccountIds.length === 0) return [];
  return [
    {
      sql: `UPDATE accounts SET default_book_id = ?, ${SET_STAMP}
        WHERE default_book_id IS NULL AND id IN (${placeholders(clearedAccountIds.length)})
          AND EXISTS (SELECT 1 FROM books WHERE id = ?)`,
      params: [bookId, now, ...clearedAccountIds, bookId],
    },
  ];
}

/**
 * Brings the Book back and gives it back to the cleared Accounts, only those that
 * still have no default Book: a choice made during the Undo window is kept.
 */
export function undoArchiveBookStatements(
  bookId: BookId,
  clearedAccountIds: readonly AccountId[],
  now: UtcMillis,
): Statement[] {
  return [
    unarchiveBookStatement(bookId, now),
    ...giveBackDefaultBookStatements(bookId, clearedAccountIds, now),
  ];
}

export function unarchiveBookStatement(bookId: BookId, now: UtcMillis): Statement {
  return {
    sql: `UPDATE books SET is_archived = 0, ${SET_STAMP}
      WHERE id = ? AND is_default = 0`,
    params: [now, bookId],
  };
}
