import {
  type Account,
  type AccountId,
  type DeleteMarker,
  type Entry,
  type RecentlyDeletedItem,
  restoreStamp,
  type UtcMillis,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { insertEntryWhenStatement } from './entries-repository';
import {
  dropGoneBudgetLinkStatement,
  reinsertBudgetRowsStatements,
  removeBudgetRowsStatements,
} from './recently-deleted-budget-statements';
import {
  dropUnfitGoalLinkStatement,
  reinsertGoalRowsStatements,
  removeGoalRowsStatements,
  unlinkGoneGoalStatements,
} from './recently-deleted-goal-statements';
import {
  reinsertLoanRowsStatements,
  removeLoanRowsStatements,
} from './recently-deleted-loan-statements';
import {
  reinsertBookRowsStatements,
  reinsertCategoryRowsStatements,
  removeBookRowsStatements,
  removeCategoryRowsStatements,
} from './recently-deleted-ledger-statements';
import { BIN_COLUMNS, BIN_EXISTS, itemParams } from './recently-deleted-row';
import {
  reinsertSavedReportRowsStatements,
  removeSavedReportRowsStatements,
} from './recently-deleted-saved-report';
import {
  reinsertTaxFilingRowsStatements,
  removeTaxFilingRowsStatements,
} from './recently-deleted-tax-filing';
import {
  reinsertTaxRateRowsStatements,
  removeTaxRateRowsStatements,
} from './recently-deleted-tax-rate';
import { insertMarkerWhenStatement } from './marker-statements';
import { payloadToJson } from './recently-deleted-payload';
import { placeholders, SET_STAMP } from './sql-fragment';
import { ACCOUNT_COLUMNS } from './table-columns';

/** Puts one item in the bin. Replacing the same id keeps a retried write safe. */
export function insertItemStatement(item: RecentlyDeletedItem): Statement {
  return {
    sql: `INSERT OR REPLACE INTO recently_deleted (${BIN_COLUMNS.join(', ')})
      VALUES (${placeholders(BIN_COLUMNS.length)})`,
    params: itemParams(item),
  };
}

/**
 * Rewrites the changed fields of one bin item (payload, title and the id lists) and stamps it.
 * With `onlyIfStamp` it writes only while the item still carries that stamp: unchanged since.
 */
export function updateBinItemStatement(
  item: RecentlyDeletedItem,
  now: UtcMillis,
  onlyIfStamp?: UtcMillis,
): Statement {
  return {
    sql: `UPDATE recently_deleted
      SET rows_json = ?, title = ?, account_ids = ?, category_ids = ?, book_ids = ?, ${SET_STAMP}
      WHERE id = ?${onlyIfStamp === undefined ? '' : ' AND ? = updated_at'}`,
    params: [
      payloadToJson(item.payload),
      item.title,
      JSON.stringify(item.accountIds),
      JSON.stringify(item.categoryIds),
      JSON.stringify(item.bookIds),
      now,
      item.id,
      ...(onlyIfStamp === undefined ? [] : [onlyIfStamp]),
    ],
  };
}

/** Removes one Entry row. The caller adds the bin item or Delete Marker that goes with it. */
export function deleteEntryRowStatement(id: string): Statement {
  return { sql: 'DELETE FROM entries WHERE id = ?', params: [id] };
}

/** Removes one Account row; the Default Account is never removed. */
export function deleteAccountRowStatement(id: string): Statement {
  return { sql: 'DELETE FROM accounts WHERE id = ? AND is_default = 0', params: [id] };
}

/** Removes one bin item. Dropping by hand adds a marker; the expiry purge does not. */
export function deleteBinItemStatement(id: string): Statement {
  return { sql: 'DELETE FROM recently_deleted WHERE id = ?', params: [id] };
}

/** The marker that tells every Device a bin item is gone for good. */
export const binItemMarker = (item: RecentlyDeletedItem, stamp: UtcMillis): DeleteMarker => ({
  id: `recently_deleted:${item.id}`,
  tableName: 'recently_deleted',
  rowId: item.id,
  deletedAt: stamp,
});

/**
 * Drops a bin item with its marker. The marker comes first and is written only while the item is
 * still in the bin, so a late or repeated drop leaves the marker and its time as they are.
 */
export function dropItemStatements(item: RecentlyDeletedItem, stamp: UtcMillis): Statement[] {
  return [
    insertMarkerWhenStatement(binItemMarker(item, stamp), { sql: BIN_EXISTS, params: [item.id] }),
    deleteBinItemStatement(item.id),
    ...(item.payload.type === 'goal' ? unlinkGoneGoalStatements(item.payload, stamp) : []),
  ];
}

/** Removes the live rows of an item. */
export function removeRowsStatements(item: RecentlyDeletedItem): Statement[] {
  const { payload } = item;
  switch (payload.type) {
    case 'entry':
      return [deleteEntryRowStatement(payload.entry.id)];
    case 'transfer':
      return payload.halves.map((half) => deleteEntryRowStatement(half.id));
    case 'account':
      return [deleteAccountRowStatement(payload.account.id)];
    case 'category':
      return removeCategoryRowsStatements(payload);
    case 'book':
      return removeBookRowsStatements(payload);
    case 'budget':
      return removeBudgetRowsStatements(payload);
    case 'goal':
      return removeGoalRowsStatements(payload, deleteEntryRowStatement);
    case 'loan':
      return removeLoanRowsStatements(payload, deleteEntryRowStatement);
    case 'tax-rate':
      return removeTaxRateRowsStatements(payload);
    case 'saved-report':
      return removeSavedReportRowsStatements(payload);
    case 'tax-filing':
      return removeTaxFilingRowsStatements(payload);
  }
}

/**
 * Inserts an Entry only while the bin row still exists, so a Delete forever, purge or Empty now
 * that dropped the item first cannot be undone by a late Undo or restore (same transaction).
 * A live row with the same id (it came back another way) is left alone: the insert is skipped,
 * the bin item still drops, and the transaction does not fail on the primary key.
 */
const binEntryStatement = (entry: Entry, itemId: string): Statement =>
  insertEntryWhenStatement(entry, { sql: BIN_EXISTS, params: [itemId] });

/**
 * Restores an Account open (`is_closed = 0`) while the bin row exists, clearing `default_book_id`
 * to NULL if its Book is missing or archived.
 */
function guardedAccountStatement(
  account: Account,
  itemId: string,
  updatedAt: UtcMillis,
): Statement {
  return {
    sql: `INSERT INTO accounts (${ACCOUNT_COLUMNS.join(', ')})
      SELECT ?, ?, ?, ?, ?,
        CASE WHEN ? IS NOT NULL AND EXISTS (SELECT 1 FROM books WHERE id = ? AND is_archived = 0)
          THEN ? ELSE NULL END,
        ?, ?, ?, 0, ?, ?
      WHERE ${BIN_EXISTS}
        AND NOT EXISTS (SELECT 1 FROM accounts WHERE id = ?)`,
    params: [
      account.id,
      account.name,
      account.type,
      account.last4,
      account.currency,
      account.defaultBookId,
      account.defaultBookId,
      account.defaultBookId,
      account.colour,
      account.sortOrder,
      account.isDefault ? 1 : 0,
      updatedAt,
      updatedAt,
      itemId,
      account.id,
    ],
  };
}

/**
 * Puts the live rows of an item back, each stamped `restoreStamp(item.deletedAt, now)` so the
 * restore beats the delete on every Device (02 §4.12.4).
 * `targetAccountId` moves a single Entry to another Account (its Book stays, D5); a Transfer
 * never moves. Each insert is skipped when the bin row is already gone.
 */
export function reinsertRowsStatements(
  item: RecentlyDeletedItem,
  now: UtcMillis,
  targetAccountId?: AccountId,
): Statement[] {
  const updatedAt = restoreStamp(item.deletedAt, now);
  const { payload } = item;
  switch (payload.type) {
    case 'entry': {
      const accountId = targetAccountId ?? payload.entry.accountId;
      return [
        binEntryStatement({ ...payload.entry, accountId, updatedAt }, item.id),
        dropGoneBudgetLinkStatement(payload.entry.id, item.id),
        dropUnfitGoalLinkStatement(payload.entry.id, item.id),
      ];
    }
    case 'transfer':
      return payload.halves.flatMap((half) => [
        binEntryStatement({ ...half, updatedAt }, item.id),
        dropUnfitGoalLinkStatement(half.id, item.id),
      ]);
    case 'account':
      return [guardedAccountStatement(payload.account, item.id, updatedAt)];
    case 'category':
      return reinsertCategoryRowsStatements(payload, item.id, updatedAt);
    case 'book':
      return reinsertBookRowsStatements(payload, item.id, updatedAt);
    case 'budget':
      return reinsertBudgetRowsStatements(payload, item.id, updatedAt);
    case 'goal':
      return reinsertGoalRowsStatements(payload, item.id, updatedAt, (entry) =>
        binEntryStatement({ ...entry, updatedAt }, item.id),
      );
    case 'loan':
      return reinsertLoanRowsStatements(payload, item.id, updatedAt, (entry) =>
        binEntryStatement({ ...entry, updatedAt }, item.id),
      );
    case 'tax-rate':
      return reinsertTaxRateRowsStatements(payload, item.id, updatedAt);
    case 'saved-report':
      return reinsertSavedReportRowsStatements(payload, item.id, updatedAt);
    case 'tax-filing':
      return reinsertTaxFilingRowsStatements(payload, item.id, updatedAt);
  }
}
