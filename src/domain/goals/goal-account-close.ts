import type { AccountId } from '../accounts/account';
import type { Entry } from '../entries/entry';

/** The Entries less every row of the Transfers in `groups`; a row outside a Transfer stays. */
const withoutTransfers = (entries: readonly Entry[], groups: ReadonlySet<string | null>): Entry[] =>
  entries.filter((e) => e.transferGroup === null || !groups.has(e.transferGroup));

/**
 * The Entries a binned Goal keeps when `accountId` closes: each waiting Entry on the Account is
 * dropped, and with it the other half of its Transfer (by `transferGroup`). Null when nothing
 * leaves, so the bin item is left as it is.
 */
export function goalEntriesAfterClose(
  entries: readonly Entry[],
  accountId: AccountId,
): Entry[] | null {
  const leaving = entries.filter((e) => e.status === 'scheduled' && e.accountId === accountId);
  if (leaving.length === 0) return null;
  const gone = new Set(leaving.map((e) => e.id));
  return withoutTransfers(entries, new Set(leaving.map((e) => e.transferGroup))).filter(
    (e) => !gone.has(e.id),
  );
}

/**
 * The Entries a binned Goal keeps when `sourceId` merges into `targetId`: a Transfer between the two
 * is dropped with both halves (02 section 4.12 rule 9), the rest of `sourceId` moves to `targetId`.
 */
export function goalEntriesAfterMerge(
  entries: readonly Entry[],
  sourceId: AccountId,
  targetId: AccountId,
): Entry[] {
  const groupsOn = (accountId: AccountId) =>
    new Set(entries.filter((e) => e.accountId === accountId).map((e) => e.transferGroup));
  const onTarget = groupsOn(targetId);
  const between = new Set([...groupsOn(sourceId)].filter((group) => onTarget.has(group)));
  return withoutTransfers(entries, between).map((e) =>
    e.accountId === sourceId ? { ...e, accountId: targetId } : e,
  );
}
