import {
  type AccountId,
  changedLoanRowAlone,
  checkRestore,
  planGroupRestore,
  type RecentlyDeletedItem,
  type RestoreCheck,
  type RestoreContext,
  restoreStamp,
  transferHalvesOf,
  type RetentionDays,
  removedByShortening,
  isExpired,
  type UtcMillis,
} from '@/domain';
import type { LostLinks } from '@/domain/recently-deleted/lost-link-text';

import type { ReadClient, Statement } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import { listAccounts } from './accounts-repository';
import { listBooks } from './books-repository';
import { listCategories } from './categories-repository';
import { getTransferHalves } from './entries-repository';
import { listSavedReports } from './saved-reports-repository';
import { listTaxFilings } from './tax-filings-repository';
import { listTaxRates } from './tax-rates-repository';
import { lostLinks } from './lost-links';
import { loanRestoreFacts } from './recently-deleted-loan-facts';
import { getBinItem, getGroupItems, listAllBinItems } from './recently-deleted-repository';
import {
  deleteBinItemStatement,
  dropItemStatements,
  reinsertRowsStatements,
} from './recently-deleted-statements';
import { NO_ROWS, type RestoredRows, restoredRows } from './restored-rows';
import { repairedItems } from './repaired-items';
import { assertLoanRowsFit } from './recently-deleted-undo-loans';
import { guardedRestoreStatements, isLedgerItem, readLoansOf } from './restore-guards';
import { guardedRowRestoreStatements, readCompared, RefusedUndoError } from './restore-guards-rows';
import { withinPlans } from './restore-plan-trim';
import {
  getRecentlyDeletedRetention,
  setRecentlyDeletedRetentionStatement,
} from './settings-repository';

/** What a restore met: it went back, it was refused for a reason (item kept), or it is gone. */
export type RestoreOutcome =
  | { readonly kind: 'restored'; readonly lost?: LostLinks }
  | {
      readonly kind: 'refused';
      readonly check: RestoreCheck;
      /** The row can come back at once as an ordinary Entry (`changedLoanRowAlone`). */
      readonly withoutLoan?: true;
    }
  | { readonly kind: 'gone' };

/** An Installment that would ask for nothing: all that is left on its Loan waits already. */
export const nothingLeftToAsk: RestoreOutcome = {
  kind: 'refused',
  check: { kind: 'loan-refused', reason: 'above-limit' },
};

/** Puts one item back (to `targetAccountId` when picked) and drops it from the bin. */
export function restoreStatements(
  item: RecentlyDeletedItem,
  now: UtcMillis,
  targetAccountId?: AccountId,
): Statement[] {
  return [
    ...reinsertRowsStatements(item, now, targetAccountId),
    ...dropItemStatements(item, restoreStamp(item.deletedAt, now)),
  ];
}

/** Several items back in one transaction (Undo, Restore all); each leaves the bin. */
export function restoreItemsStatements(
  items: readonly RecentlyDeletedItem[],
  now: UtcMillis,
): Statement[] {
  return items.flatMap((item) => restoreStatements(item, now));
}

/**
 * Undo of a Category, Subcategory, Book, Tax Rate, Saved Report or Tax Filing delete is checked like
 * a restore (name now taken, main Category gone, period filed again): it throws, writing nothing, so
 * the caller shows the Undo failure text. The item stays in Recently Deleted, where the person sees why.
 * Of an Entry only its Loan is checked.
 */
async function assertUndoable(
  client: ReadClient,
  items: readonly RecentlyDeletedItem[],
): Promise<void> {
  await assertLoanRowsFit(client, items);
  const checked = items.filter((item) =>
    ['category', 'book', 'tax-rate', 'saved-report', 'tax-filing'].includes(item.itemType),
  );
  if (checked.length === 0) return;
  const ctx = await restoreContext(client, await listAllBinItems(client), checked);
  if (checked.some((item) => checkRestore(item, ctx).kind !== 'ok')) {
    throw new RefusedUndoError();
  }
}

/** The bin item an Undo brings back: throws when it is gone or can no longer come back. */
export async function getUndoItem(
  client: ReadClient,
  itemId: string,
): Promise<RecentlyDeletedItem> {
  const item = await getBinItem(client, itemId);
  if (item === null) throw nothingToUndo();
  await assertUndoable(client, [item]);
  return (await repairedItems(client, [item]))[0] ?? item;
}

/** The bin items of one delete action as an Undo brings them back: throws when there is none or one can no longer come back. */
export async function undoableItems(
  client: ReadClient,
  items: readonly RecentlyDeletedItem[],
): Promise<RecentlyDeletedItem[]> {
  if (items.length === 0) throw nothingToUndo();
  await assertUndoable(client, items);
  return repairedItems(client, items);
}

const nothingToUndo = () => new StorageError(new Error('Nothing is left to undo.'));

/** Delete forever: drops the item for good, with its marker. */
export function deleteForeverStatements(item: RecentlyDeletedItem, now: UtcMillis): Statement[] {
  return dropItemStatements(item, restoreStamp(item.deletedAt, now));
}

/** Empty now: drops every item, one marker each. */
export function emptyAllStatements(
  items: readonly RecentlyDeletedItem[],
  now: UtcMillis,
): Statement[] {
  return items.flatMap((item) => deleteForeverStatements(item, now));
}

/** The expiry purge: every Device computes it, so it writes no marker. */
export function purgeExpiredStatements(expired: readonly RecentlyDeletedItem[]): Statement[] {
  return expired.map((item) => deleteBinItemStatement(item.id));
}

/**
 * Keep for: saves the days, drops (with markers) the items a shorter value removes, and purges
 * (no markers, like the expiry purge) the items already expired under the saved value.
 */
export function applyRetentionStatements(
  days: RetentionDays,
  removed: readonly RecentlyDeletedItem[],
  expired: readonly RecentlyDeletedItem[],
  now: UtcMillis,
): Statement[] {
  return [
    setRecentlyDeletedRetentionStatement(days, now),
    ...emptyAllStatements(removed, now),
    ...purgeExpiredStatements(expired),
  ];
}

/** `checked` holds the items about to be checked against the context. */
export async function restoreContext(
  client: ReadClient,
  bin: readonly RecentlyDeletedItem[],
  checked: readonly RecentlyDeletedItem[],
): Promise<RestoreContext> {
  // Every live Tax Filing when a filing is being checked, else empty: another restore or Undo
  // does not read the filings, so it still works when they cannot be read.
  const checksFilings = checked.some((item) => item.itemType === 'tax-filing');
  const [accounts, categories, books, taxRates, savedReports, taxFilings] = await Promise.all([
    listAccounts(client),
    listCategories(client),
    listBooks(client),
    listTaxRates(client),
    listSavedReports(client),
    checksFilings ? listTaxFilings(client) : [],
  ]);
  const loans = await loanRestoreFacts(client, bin);
  const groups = new Set(
    checked.flatMap(transferHalvesOf).flatMap((half) => half.transferGroup ?? []),
  );
  const live = await Promise.all([...groups].map((group) => getTransferHalves(client, group)));
  const read = { accounts, categories, books, taxRates, savedReports, taxFilings, loans };
  return { ...read, transferHalves: live.flat(), bin };
}

/**
 * Restore one item. `ok` goes back as it was; a closed Account needs `targetAccountId` from the
 * check's targets (the original Book stays, D5). Anything else is refused and the item is kept.
 */
export async function planRestoreItem(
  client: ReadClient,
  itemId: string,
  now: UtcMillis,
  targetAccountId?: AccountId,
): Promise<{ statements: Statement[]; outcome: RestoreOutcome } & RestoredRows> {
  const found = await getBinItem(client, itemId);
  if (found === null) return { statements: [], outcome: { kind: 'gone' }, ...NO_ROWS };
  const loans = await readLoansOf(client, [found]);
  const compared = await readCompared(client, found);
  const [item = found] = await repairedItems(client, [found]);
  const context = await restoreContext(client, await listAllBinItems(client), [item]);
  const check = checkRestore(item, context);
  const target =
    check.kind === 'account-closed' && check.targets.some((a) => a.id === targetAccountId)
      ? targetAccountId
      : undefined;
  if (check.kind !== 'ok' && target === undefined) {
    const refused = { kind: 'refused', check } as const;
    const alone = changedLoanRowAlone(item, check, context);
    const outcome = alone === null ? refused : ({ ...refused, withoutLoan: true } as const);
    return { statements: [], outcome, ...NO_ROWS };
  }
  const { items, trims } = await withinPlans(client, [movedTo(item, target)], now);
  if (items.length === 0) return { statements: [], outcome: nothingLeftToAsk, ...NO_ROWS };
  const lost = await lostLinks(client, items);
  return {
    statements: isLedgerItem(item)
      ? guardedRestoreStatements(items, now, { loans, moved: target !== undefined, trims })
      : guardedRowRestoreStatements(item, now, compared),
    outcome: { kind: 'restored', ...(lost && { lost }) },
    ...restoredRows([item]),
  };
}

/** The Entry on the picked Account; its Book stays (D5). Without one, the item as it is. */
const movedTo = (item: RecentlyDeletedItem, accountId?: AccountId): RecentlyDeletedItem =>
  accountId === undefined || item.payload.type !== 'entry'
    ? item
    : { ...item, payload: { type: 'entry', entry: { ...item.payload.entry, accountId } } };

/**
 * Restore all of one delete action: eligible items come back, the others are skipped and counted.
 * Only a delete in the ledger holds more than one item, so a group is Entries and Transfers or one
 * item of another kind. `itemIds`: the items that come back.
 */
export async function planRestoreGroup(
  client: ReadClient,
  groupId: string,
  now: UtcMillis,
): Promise<
  { statements: Statement[]; restored: number; kept: number; itemIds: string[] } & RestoredRows & {
      lost?: LostLinks;
    }
> {
  const items = await getGroupItems(client, groupId);
  const loans = await readLoansOf(client, items);
  const [first] = items;
  const compared = first === undefined ? null : await readCompared(client, first);
  const eligible = planGroupRestore(
    await repairedItems(client, items),
    await restoreContext(client, await listAllBinItems(client), items),
  );
  const { items: restore, stays, trims } = await withinPlans(client, eligible.restore, now);
  // A delete of anything but Entries and Transfers holds one item.
  const [only] = restore;
  const lost = await lostLinks(client, restore);
  return {
    statements:
      compared !== null && only !== undefined && !isLedgerItem(only)
        ? guardedRowRestoreStatements(only, now, compared)
        : guardedRestoreStatements(restore, now, { loans, trims }),
    restored: restore.length,
    kept: eligible.kept.length + stays.length,
    ...restoredRows(restore),
    itemIds: restore.map(({ id }) => id),
    ...(lost && { lost }),
  };
}

/** Reads the saved value and the bin; `removed` is what the confirm counts (marker drops only). */
export async function planApplyRetention(
  client: ReadClient,
  days: RetentionDays,
  now: UtcMillis,
): Promise<{ statements: Statement[]; removed: number }> {
  const saved = await getRecentlyDeletedRetention(client);
  const items = await listAllBinItems(client);
  const removed = removedByShortening(items, saved, days, now);
  const expired = items.filter((item) => isExpired(item, saved, now));
  return {
    statements: applyRetentionStatements(days, removed, expired, now),
    removed: removed.length,
  };
}

/** Expired items under the saved retention; none of them show on the page already. */
export async function planPurgeExpired(
  client: ReadClient,
  now: UtcMillis,
): Promise<{ statements: Statement[]; purged: number }> {
  const days = await getRecentlyDeletedRetention(client);
  const expired = (await listAllBinItems(client)).filter((item) => isExpired(item, days, now));
  return { statements: purgeExpiredStatements(expired), purged: expired.length };
}
