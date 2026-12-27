import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { getBinItem, haveLeftBin } from '../repositories/recently-deleted-repository';
import { getUndoItem } from '../repositories/recently-deleted-restore';
import {
  guardedRowRestoreStatements,
  readCompared,
  RefusedUndoError,
} from '../repositories/restore-guards-rows';
import { planUnmarkTaxFiling } from '../repositories/tax-filing-unmark-repository';
import { saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import { voidWrite } from './planned-write';
import { useReadThenWrite, useRowDelete } from './read-then-write';

/**
 * Unmarks a Tax Filing: it moves to Recently Deleted with its Delete Marker; the result is
 * `{ kind: 'deleted'; itemId }` (Undo takes the `itemId`), or `{ kind: 'gone' }` when it was
 * already gone.
 */
export const useUnmarkTaxFiling = () =>
  useRowDelete(
    'tax_filings',
    'taxFilingId',
    saveKeys.taxFilingUnmark,
    planUnmarkTaxFiling,
    BIN_REFRESH,
    true,
  );

/**
 * Undoes an unmark while its item is present; refused like a restore (same return, Book gone). It
 * is written whole or not at all: a filing of the same return may land after the check.
 */
export const useUndoUnmarkTaxFiling = (): UseMutationResult<
  void,
  DbError,
  { readonly itemId: string }
> =>
  useReadThenWrite(
    async (client, { itemId }: { readonly itemId: string }, now) => {
      const found = await getBinItem(client, itemId);
      // Read before the check: a row saved after this holds the write back.
      const compared = found === null ? null : await readCompared(client, found);
      const item = await getUndoItem(client, itemId);
      return voidWrite(
        saveKeys.recentlyDeletedGroup(item.groupId),
        compared === null ? [] : guardedRowRestoreStatements(item, now, compared),
      );
    },
    BIN_REFRESH,
    async (client, { itemId }) => {
      if (!(await haveLeftBin(client, [itemId]))) throw new RefusedUndoError();
    },
  );
