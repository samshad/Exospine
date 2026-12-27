import {
  type Account,
  type AccountId,
  type Book,
  bookAfterAccountMove,
  type BookId,
  type CategoryId,
  type CategoryKind,
  copyTargets,
  type Entry,
  hasActiveBusinessBook,
  isBookRefused,
  planBulk,
  type Rebooked,
  utcMillis,
} from '@/domain';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { listAccounts } from '../repositories/accounts-repository';
import { listBooks } from '../repositories/books-repository';
import {
  type BulkEditRow,
  type BulkEditToken,
  type BulkFieldPatch,
  bulkFieldStatements,
  undoBulkStatements,
} from '../repositories/bulk-statements';
import { listCategories } from '../repositories/categories-repository';
import { getSelectionRows, type SelectionRow, unchangedIds } from '../repositories/selection-rows';
import { saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import {
  type BulkWriteSkip,
  mixRows,
  rowCount,
  selectionKeys,
  splitChanged,
  withChanged,
} from './bulk-support';
import { useReadThenWrite } from './read-then-write';

/** What a bulk edit sets: the dialog's pick. Category writes the Category and Subcategory together. */
export type BulkEditPick =
  | {
      readonly action: 'category';
      readonly categoryId: CategoryId;
      readonly subcategoryId: CategoryId | null;
      /** The Kind the dialog was on, so Refunds are told apart from plain changes. */
      readonly pickedKind: CategoryKind;
    }
  | {
      readonly action: 'account';
      readonly accountId: AccountId;
      /** The Book being viewed, which a row that gives up its Book lands in when the target has no default Book. */
      readonly viewedBookId: BookId | null;
    }
  | { readonly action: 'book'; readonly bookId: BookId };

export interface BulkEditInput {
  /** The rows the dialog showed; a row whose stamp moved since is skipped as `changed`. */
  readonly rows: readonly SelectionRow[];
  readonly pick: BulkEditPick;
}

export interface BulkEditResult {
  /** Hand to `useUndoBulkEdit`; null when nothing was written. */
  readonly token: BulkEditToken | null;
  readonly done: { readonly entries: number; readonly transfers: number };
  readonly skipped: readonly BulkWriteSkip[];
  /** What an Account pick moved to another Book; null when nothing did, or while Books are hidden. */
  readonly rebooked: Rebooked | null;
}

interface Stored {
  readonly accounts: readonly Account[];
  readonly books: readonly Book[];
}

/** What a pick sets on one row, as columns to write and as the fields the filed-return question reads. */
function patchOf(
  pick: BulkEditPick,
  row: Entry,
  { accounts, books }: Stored,
): { columns: BulkFieldPatch; fields: Partial<Entry> } {
  switch (pick.action) {
    case 'category': {
      const { categoryId, subcategoryId } = pick;
      return {
        columns: { category_id: categoryId, subcategory_id: subcategoryId },
        fields: { categoryId, subcategoryId },
      };
    }
    case 'account': {
      const { accountId, viewedBookId } = pick;
      const target = accounts.find((account) => account.id === accountId);
      const viewedBook = books.find((book) => book.id === viewedBookId);
      const bookId =
        target === undefined
          ? row.bookId
          : bookAfterAccountMove(row, target, { accounts, books, viewedBook });
      return {
        columns: { account_id: accountId, book_id: bookId },
        fields: { accountId, bookId },
      };
    }
    case 'book':
      return { columns: { book_id: pick.bookId }, fields: { bookId: pick.bookId } };
  }
}

/**
 * A move needs an open Account in the row's currency: the dialog only offers those, but the
 * target can close, or a row can change, between the dialog and the write. A Book that was
 * archived or deleted since takes no row either. A row already on the target writes nothing.
 */
function takes(pick: BulkEditPick, { accounts, books }: Stored, row: Entry): boolean {
  if (pick.action === 'category') return true;
  if (pick.action === 'book') {
    const { bookId } = pick;
    if (row.bookId === bookId) return true;
    return books.some((book) => book.id === bookId) && !isBookRefused(bookId, books, row.bookId);
  }
  if (row.accountId === pick.accountId) return true;
  const target = accounts.find((account) => account.id === pick.accountId);
  return target !== undefined && copyTargets(row, [target]).length > 0;
}

/** How many written rows an Account pick put in another Book; they all land in the same one. */
function rebookedBy(
  pick: BulkEditPick,
  written: readonly BulkEditRow[],
  patches: ReadonlyMap<string, Partial<Entry>>,
  books: readonly Book[],
): Rebooked | null {
  if (pick.action !== 'account' || !hasActiveBusinessBook(books)) return null;
  const moved = written.filter((row) => 'book_id' in row.old);
  const bookId = patches.get(moved[0]?.id ?? '')?.bookId;
  const book = books.find((candidate) => candidate.id === bookId);
  return book === undefined ? null : { count: moved.length, bookName: book.name };
}

/**
 * Category, Account or Book for a selection in one batch (plan C §4, 02 §4.4.10). Closed Account
 * rows, Transfers and Balance Corrections are skipped as `planBulk` says; a row changed or deleted
 * since the dialog read it is skipped as `changed`. Only the changed fields are written.
 */
export function useBulkEdit(): UseMutationResult<BulkEditResult, DbError, BulkEditInput> {
  return useReadThenWrite<BulkEditInput, BulkEditResult>(async (client, { rows, pick }, now) => {
    const [fresh, accounts, books, categories] = await Promise.all([
      getSelectionRows(client, selectionKeys(rows)),
      listAccounts(client),
      pick.action === 'category' ? [] : listBooks(client),
      listCategories(client),
    ]);
    const plan = planBulk(pick.action, mixRows(rows, fresh), {
      accounts,
      categories,
      pickedKind: pick.action === 'category' ? pick.pickedKind : null,
    });
    const split = splitChanged(plan.eligible, rows, fresh);
    // A row the target Account or Book cannot take is counted as `changed` too (ADR 0019 skip-and-count).
    const unchanged = split.unchanged.filter((row) => takes(pick, { accounts, books }, row));
    const kept = new Set(unchanged);
    const changed = rowCount(plan.eligible.filter((row) => !kept.has(row)));
    const skipped = withChanged(plan.skipped, changed);
    const actionId = newId();
    const patched = unchanged.map((row) => ({ row, ...patchOf(pick, row, { accounts, books }) }));
    const parts = patched.map(({ row, columns }) => bulkFieldStatements([row], columns, now));
    const statements = parts.flatMap((part) => part.statements);
    const written = parts.flatMap((part) => part.written);
    const fieldsById = new Map<string, Partial<Entry>>(
      patched.map(({ row, fields }) => [row.id, fields]),
    );
    const writtenIds = new Set<string>(written.map((row) => row.id));
    return {
      key: saveKeys.bulk(actionId),
      statements,
      result: {
        token: written.length === 0 ? null : { actionId, rows: written },
        done: {
          entries: rowCount(unchanged.filter((row) => writtenIds.has(row.id))),
          transfers: 0,
        },
        skipped,
        rebooked: rebookedBy(pick, written, fieldsById, books),
      },
      filed: {
        verb: 'save',
        before: unchanged,
        after: patched.map(({ row, fields }) => ({ ...row, ...fields })),
        total: unchanged.length,
      },
    };
  }, BIN_REFRESH);
}

export interface UndoBulkEditResult {
  readonly restored: number;
  /** Rows changed or deleted since, which Undo leaves alone. */
  readonly left: number;
}

/** Puts a bulk edit back, only on rows still carrying the stamp it wrote (02 §4.4.12). */
export function useUndoBulkEdit(): UseMutationResult<UndoBulkEditResult, DbError, BulkEditToken> {
  return useReadThenWrite<BulkEditToken, UndoBulkEditResult>(async (client, token, now) => {
    const kept = await unchangedIds(client, token.rows);
    const unchanged = { ...token, rows: token.rows.filter((row) => kept.has(row.id)) };
    return {
      key: saveKeys.bulk(`undo:${token.actionId}`),
      statements: undoBulkStatements(unchanged, utcMillis(now)),
      result: { restored: unchanged.rows.length, left: token.rows.length - unchanged.rows.length },
    };
  }, BIN_REFRESH);
}
