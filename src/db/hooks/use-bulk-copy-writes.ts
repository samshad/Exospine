import {
  type BookId,
  copyToAccount,
  type Entry,
  planBulk,
  utcMillis,
  type AccountId,
} from '@/domain';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { newEntryId } from './new-entry-id';
import { listAccounts } from '../repositories/accounts-repository';
import { listBooks } from '../repositories/books-repository';
import {
  type BulkCopyToken,
  countUndoneCopies,
  undoCopyStatements,
} from '../repositories/bulk-statements';
import { listCategories } from '../repositories/categories-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { getSelectionRows, type SelectionRow, unchangedIds } from '../repositories/selection-rows';
import { saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import { type BulkWriteSkip, selectionKeys, withChanged } from './bulk-support';
import { useReadThenWrite } from './read-then-write';

export interface BulkCopyInput {
  /** The rows the dialog showed; the write re-reads them by their keys. */
  readonly rows: readonly SelectionRow[];
  readonly targetId: AccountId;
  /** The Book being viewed, which a copy lands in when the target has no default Book. */
  readonly viewedBookId: BookId | null;
}

export interface BulkCopyResult {
  /** Hand to `useUndoBulkCopy`; null when nothing was written. */
  readonly token: BulkCopyToken | null;
  readonly done: { readonly entries: number; readonly transfers: number };
  readonly skipped: readonly BulkWriteSkip[];
}

/**
 * Copies each Standard Entry on a Closed Account to the picked open Account, one new Entry per
 * row, in one batch (D3, 02 §4.4.5). Open-Account rows, Transfers and Balance Corrections are
 * skipped as `planBulk` says. A row the target cannot take (another currency, or the target
 * closed or gone since) is skipped and counted as `changed`.
 * `onLate` hears the result of a copy the Save Tracker kept, once it was saved after all, and what
 * was handed to that press, so that it is told apart from another one that waited.
 */
export function useBulkCopy<Input extends BulkCopyInput>(
  onLate?: (result: BulkCopyResult, saidUnchecked: boolean, input: Input) => void,
): UseMutationResult<BulkCopyResult, DbError, Input> {
  return useReadThenWrite<Input, BulkCopyResult>(
    async (client, input, now) => {
      const { rows, targetId, viewedBookId } = input;
      const [fresh, accounts, categories, books] = await Promise.all([
        getSelectionRows(client, selectionKeys(rows)),
        listAccounts(client),
        listCategories(client),
        listBooks(client),
      ]);
      const plan = planBulk(
        'copy',
        fresh.map((row) => row.entry),
        { accounts, categories, pickedKind: null },
      );
      const target = accounts.find((account) => account.id === targetId);
      const viewedBook = books.find((book) => book.id === viewedBookId);
      const actionId = newId();
      const copies: Entry[] = [];
      for (const source of plan.eligible) {
        if (target === undefined) continue;
        const copy = copyToAccount(source, target, { newId: newEntryId(), books, viewedBook, now });
        if (copy.ok) copies.push(copy.value);
      }
      // A row the target cannot take (closed since, gone, or another currency) is counted as
      // `changed`, not dropped: ADR 0019 counts every skipped row.
      const refused = plan.eligible.length - copies.length;
      return {
        key: saveKeys.bulk(actionId),
        statements: copies.map(createEntryStatement),
        result: {
          token:
            copies.length === 0
              ? null
              : { actionId, copies: copies.map((c) => ({ id: c.id, stamp: c.updatedAt })) },
          done: { entries: copies.length, transfers: 0 },
          skipped: withChanged(plan.skipped, refused),
        },
        filed: { verb: 'copy', before: [], after: copies, total: copies.length },
      };
    },
    BIN_REFRESH,
    undefined,
    onLate,
  );
}

// jscpd:ignore-start -- L7 result type and hook header; the rule is unchangedIds
export interface UndoBulkCopyResult {
  readonly removed: number;
  /** Copies edited or deleted since, which Undo leaves alone. */
  readonly left: number;
}

/** Removes the copies still unchanged, with a Delete Marker each; no Recently Deleted row (D4). */
export function useUndoBulkCopy(): UseMutationResult<UndoBulkCopyResult, DbError, BulkCopyToken> {
  return useReadThenWrite<BulkCopyToken, UndoBulkCopyResult>(
    async (client, token, now) => {
      // jscpd:ignore-end
      const unchanged = await unchangedIds(client, token.copies);
      return {
        key: saveKeys.bulk(`undo:${token.actionId}`),
        statements: undoCopyStatements(token, unchanged, utcMillis(now)),
        result: { removed: unchanged.size, left: token.copies.length - unchanged.size },
      };
    },
    BIN_REFRESH,
    // A copy changed by a write that waited stays: told from what was written, not from the read.
    // The Undo is saved either way, so when this cannot be read, the planned counts are told.
    (client, token, planned, { again }) =>
      again(async () => {
        const removed = await countUndoneCopies(client, token);
        return { removed, left: token.copies.length - removed };
      }).catch(() => planned),
  );
}
