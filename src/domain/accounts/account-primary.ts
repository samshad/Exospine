import { type Account, type AccountId, DEFAULT_ACCOUNT_ID } from './account';

/** Primary if open, else the open Default Account, else the first open one, else null. */
export function preselectedAccountId(
  accounts: readonly Pick<Account, 'id' | 'isDefault' | 'isClosed'>[],
  primaryId: AccountId | null,
): AccountId | null {
  const open = accounts.filter((account) => !account.isClosed);
  const primary = primaryId === null ? undefined : open.find((a) => a.id === primaryId);
  return (primary ?? open.find((a) => a.isDefault) ?? open[0])?.id ?? null;
}

/** The requested id when it names an open Account, else the preselected one. */
export function accountForNewEntry(
  accounts: readonly Account[],
  primaryId: AccountId | null,
  requested: string | null,
): AccountId | null {
  const match = accounts.find((a) => !a.isClosed && a.id === requested);
  return match?.id ?? preselectedAccountId(accounts, primaryId);
}

/** Closing the Primary Account moves Primary to the Default Account. */
export function primaryAfterClose(closed: Account, primaryId: AccountId | null): AccountId | null {
  return closed.id === primaryId ? DEFAULT_ACCOUNT_ID : primaryId;
}

/** Deleting the Primary Account moves Primary to the Default Account. */
export function primaryAfterDelete(
  deleted: Account,
  primaryId: AccountId | null,
): AccountId | null {
  return deleted.id === primaryId ? DEFAULT_ACCOUNT_ID : primaryId;
}

/** Merging the Primary Account into a target moves Primary to the target (ADR 0012). */
export function primaryAfterMerge(
  source: Account,
  target: Account,
  primaryId: AccountId | null,
): AccountId | null {
  return source.id === primaryId ? target.id : primaryId;
}
