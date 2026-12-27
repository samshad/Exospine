import {
  type Account,
  type AccountId,
  accountsClearedByArchive,
  type Book,
  type BookDeleteRefusal,
  type BookId,
  type BookUsage,
  binItemId,
  checkBookDelete,
} from '@/domain';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import {
  archiveBookStatements,
  createBookStatement,
  undoArchiveBookStatements,
  unarchiveBookStatement,
  updateBookStatement,
} from '../repositories/books-repository';
import {
  deleteBookStatements,
  getBookUsage,
  undoDeleteBookStatements,
} from '../repositories/book-delete-repository';
import { listAccounts } from '../repositories/accounts-repository';
import { heldBack, rowExists } from '../repositories/guarded-delete-statements';
import { saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import { goneWrite, type GoneResult, usePlannedWrite, voidWrite } from './planned-write';
import { queryKeys } from './query-keys';
import { useGuardedDelete, useUndoDelete } from './read-then-write';

export interface ArchiveBookInput {
  book: Book;
  accounts: readonly Account[];
}

export interface ArchiveBookResult {
  clearedAccountIds: readonly AccountId[];
}

export interface UndoArchiveBookInput {
  bookId: BookId;
  clearedAccountIds: readonly AccountId[];
}

/** Every Book write refreshes Books and Accounts (default Books live on Accounts). */
const refreshed = [queryKeys.books, queryKeys.accounts];

// jscpd:ignore-start -- L4 thin write wrapper
export function useCreateBook(): UseMutationResult<void, DbError, Book> {
  return usePlannedWrite(
    (book: Book, now) => voidWrite(saveKeys.book(book.id), [createBookStatement(book, now)]),
    refreshed,
    // jscpd:ignore-end
  );
}

export function useUpdateBook(): UseMutationResult<void, DbError, Book> {
  return usePlannedWrite(
    (book: Book, now) => voidWrite(saveKeys.book(book.id), [updateBookStatement(book, now)]),
    refreshed,
  );
}

/**
 * Archive, Undo and unarchive are not full state: each has its own key.
 * The batch clears every Account on the Book (never leaves one on an archived
 * Book); the Undo list comes from the Accounts the screen saw. An Account that
 * picked the Book after that read is cleared but not restored: it keeps no
 * default Book, which is the safe side of that race.
 */
export function useArchiveBook(): UseMutationResult<ArchiveBookResult, DbError, ArchiveBookInput> {
  return usePlannedWrite(
    ({ book, accounts }: ArchiveBookInput, now) => ({
      key: saveKeys.bookAction(newId()),
      statements: archiveBookStatements(book.id, now),
      result: { clearedAccountIds: accountsClearedByArchive(book.id, accounts) },
    }),
    refreshed,
  );
}

export function useUndoArchiveBook(): UseMutationResult<void, DbError, UndoArchiveBookInput> {
  return usePlannedWrite(
    ({ bookId, clearedAccountIds }: UndoArchiveBookInput, now) =>
      voidWrite(
        saveKeys.bookAction(newId()),
        undoArchiveBookStatements(bookId, clearedAccountIds, now),
      ),
    refreshed,
  );
}

export function useUnarchiveBook(): UseMutationResult<void, DbError, BookId> {
  return usePlannedWrite(
    (bookId: BookId, now) =>
      voidWrite(saveKeys.bookAction(newId()), [unarchiveBookStatement(bookId, now)]),
    refreshed,
  );
}

export interface DeleteBookInput {
  book: Book;
}

/** A delete the guard refused or found already gone (nothing written), or the group to Undo and the Accounts cleared. */
export type DeleteBookResult =
  | { kind: 'refused'; refusal: BookDeleteRefusal; usage: BookUsage }
  | { kind: 'deleted'; itemId: string; clearedAccountIds: readonly AccountId[] }
  | GoneResult;

export interface UndoDeleteBookInput {
  /** The bin item id `useDeleteBook` returned. */
  itemId: string;
  clearedAccountIds: readonly AccountId[];
}

/**
 * Deletes a Book and clears it as any Account's default Book in one batch. It reads the use,
 * runs the domain guard and writes only when the guard allows it; the same guard in SQL holds
 * the write back if an Entry starts using it in between.
 */
export function useDeleteBook(): UseMutationResult<DeleteBookResult, DbError, DeleteBookInput> {
  return useGuardedDelete<DeleteBookInput, DeleteBookResult>(
    async (client, { book }, now) => {
      const [accounts, usage, live] = await Promise.all([
        listAccounts(client),
        getBookUsage(client, book.id),
        rowExists(client, 'books', book.id),
      ]);
      const key = saveKeys.bookDelete(book.id);
      const groupId = newId();
      const deleted = {
        kind: 'deleted' as const,
        itemId: binItemId(groupId, book.id),
        clearedAccountIds: accountsClearedByArchive(book.id, accounts),
      };
      if (!live) return goneWrite(key);
      const checked = checkBookDelete(book, usage);
      if (!checked.ok) {
        return { key, statements: [], result: { kind: 'refused', refusal: checked.error, usage } };
      }
      return { key, statements: deleteBookStatements(book, now, groupId), result: deleted };
    },
    (client, { book }, result) =>
      result.kind === 'deleted'
        ? heldBack(client, 'books', book.id, result.itemId)
        : Promise.resolve(false),
    BIN_REFRESH,
  );
}

/** Undoes a Book delete while its Recently Deleted item is present; gives back default Books. */
export function useUndoDeleteBook(): UseMutationResult<void, DbError, UndoDeleteBookInput> {
  return useUndoDelete(
    (item, { clearedAccountIds }: UndoDeleteBookInput, now) =>
      voidWrite(
        saveKeys.recentlyDeletedGroup(item.groupId),
        undoDeleteBookStatements(item, clearedAccountIds, now),
      ),
    BIN_REFRESH,
  );
}
