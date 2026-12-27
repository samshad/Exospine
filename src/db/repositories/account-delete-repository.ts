import {
  type Account,
  type AccountId,
  binItemId,
  buildDeleteBundle,
  DEFAULT_ACCOUNT_ID,
  deleteMarker,
  nextStamp,
  primaryAfterDelete,
  type RecentlyDeletedItem,
  type UtcMillis,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { setDevicePreferenceStatement } from './device-preferences-repository';
import { guardedBundleStatements } from './guarded-delete-statements';
import { allGone } from './loan-guards';
import { insertMarkerWhenStatement } from './marker-statements';
import { restoreStatements } from './recently-deleted-restore';
import { dropItemStatements } from './recently-deleted-statements';
import { allInBin, entriesOf } from './restore-guards';
import { joinFragments, wherePart } from './sql-fragment';
import { unusedSql } from './usage-repository';

/**
 * Moves an unused open non-Default Account to Recently Deleted with a Delete Marker stamped in SQL
 * `max(now, updated_at + 1)` from the live `accounts` row, and hands off Primary if needed. It
 * writes nothing when the Account is gone, closed, the Default Account, or now in use.
 */
export function deleteAccountStatements(
  account: Account,
  primaryId: AccountId | null,
  now: UtcMillis,
  groupId: string,
): Statement[] {
  const guard = joinFragments(
    [
      {
        sql: 'EXISTS (SELECT 1 FROM accounts WHERE id = ? AND is_default = 0 AND is_closed = 0)',
        params: [account.id],
      },
      unusedSql({ accountId: account.id }, binItemId(groupId, account.id)),
    ],
    ' AND ',
  );
  const after = primaryAfterDelete(account, primaryId);
  const handOff =
    after !== primaryId && after !== null
      ? [setDevicePreferenceStatement('primaryAccountId', after, guard)]
      : [];
  return guardedBundleStatements(
    buildDeleteBundle([{ type: 'account', account }], now, groupId),
    guard,
    now,
    handOff,
  );
}

/**
 * Restores a deleted Account open and restores `primaryAccountId` only if it was Primary at
 * delete time, still sits on the Default Account, and the Account is back open.
 */
export function undoDeleteAccountStatements(
  item: RecentlyDeletedItem,
  previousPrimary: AccountId | null,
  now: UtcMillis,
): Statement[] {
  const statements = restoreStatements(item, now);
  if (previousPrimary !== item.itemId) return statements;
  return [
    ...statements,
    {
      sql: `UPDATE device_preferences SET value = ?
        WHERE key = 'primaryAccountId' AND value = ?
          AND EXISTS (SELECT 1 FROM accounts WHERE id = ? AND is_closed = 0)`,
      params: [item.itemId, DEFAULT_ACCOUNT_ID, item.itemId],
    },
  ];
}

/**
 * Written only while the item is still in the bin and none of its Entries is live: one restored
 * since stays, and a Transfer gets a marker for both halves or for neither.
 */
function purgedEntryMarkers(item: RecentlyDeletedItem, now: UtcMillis): Statement[] {
  const entries = entriesOf(item);
  const guard = wherePart(allInBin([item]), allGone(entries.map(({ id }) => id)));
  return entries.map(({ id, updatedAt }) =>
    insertMarkerWhenStatement(
      deleteMarker(item.groupId, { table: 'entries', id, updatedAt }, now),
      guard,
    ),
  );
}

/**
 * The bin items "Delete them for good" purges for an Account: those naming it, Transfers whole.
 * A deleted Budget, Goal or Loan is not one of them; each goes through its own flow (02 §4.3 rule 8:
 * only bin Entries and Transfers clear an Account), so the Account stays in use while one names it.
 */
export function purgeableAccountBinItems(
  accountId: AccountId,
  items: readonly RecentlyDeletedItem[],
): RecentlyDeletedItem[] {
  return items.filter(
    (item) =>
      item.itemType !== 'budget' &&
      item.itemType !== 'goal' &&
      item.itemType !== 'loan' &&
      item.accountIds.includes(accountId),
  );
}

/**
 * Purges every Recently Deleted Entry and Transfer naming `accountId` (Transfers whole) and
 * writes `max(now, updatedAt + 1)` Delete Markers for each purged item and Entry/Transfer half.
 */
export function purgeAccountBinStatements(
  accountId: AccountId,
  items: readonly RecentlyDeletedItem[],
  now: UtcMillis,
): Statement[] {
  return purgeableAccountBinItems(accountId, items).flatMap((item) => [
    // First: their guard needs the item still in the bin.
    ...purgedEntryMarkers(item, now),
    ...dropItemStatements(item, nextStamp(now, Math.max(item.deletedAt, item.updatedAt))),
  ]);
}
