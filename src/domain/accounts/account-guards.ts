import { err, ok, type Result } from '../result';
import type { Account } from './account';

export type AccountAction =
  | 'add-entry'
  | 'edit-entry'
  | 'move-entry-off'
  | 'transfer'
  | 'balance-correction'
  | 'change-attachment'
  | 'rename'
  | 'close';

export type AccountRefusal = 'account-closed' | 'default-account' | 'already-closed';

export function checkAccountClose(account: Account): Result<true, AccountRefusal> {
  if (account.isDefault) return err('default-account');
  if (account.isClosed) return err('already-closed');
  return ok(true);
}

/** One place that answers what may be done to an Account. Primary may be closed (ADR 0012). */
export function checkAccountAction(
  account: Account,
  action: AccountAction,
): Result<true, AccountRefusal> {
  if (action === 'close') return checkAccountClose(account);
  return account.isClosed ? err('account-closed') : ok(true);
}

export type MergeRefusal =
  'same-account' | 'account-closed' | 'currency-differs' | 'default-account';

/** Source is merged into target; the Default Account may only be the target. */
export function checkMerge(source: Account, target: Account): Result<true, MergeRefusal> {
  if (source.id === target.id) return err('same-account');
  if (source.isClosed || target.isClosed) return err('account-closed');
  if (source.currency !== target.currency) return err('currency-differs');
  if (source.isDefault) return err('default-account');
  return ok(true);
}

/** The part of `checkMerge` that needs only the source, for offering Merge before a target is chosen. */
export function canMergeAway(account: Account): boolean {
  return !account.isClosed && !account.isDefault;
}

export type DeleteRefusal = 'account-closed' | 'default-account' | 'in-use';

/** `usage` is the total count of things that use the Account. */
export function checkDelete(account: Account, usage: number): Result<true, DeleteRefusal> {
  if (account.isClosed) return err('account-closed');
  if (account.isDefault) return err('default-account');
  if (usage > 0) return err('in-use');
  return ok(true);
}

/** True when the Entry sits on a Closed Account. A missing Account (deleted, or not loaded yet) counts as not closed, so its Entry stays editable (spec #231 B2). */
export function isOnClosedAccount(
  entry: { readonly accountId: string | null },
  accounts: readonly Account[],
): boolean {
  if (entry.accountId === null) return false;
  return accounts.find((account) => account.id === entry.accountId)?.isClosed === true;
}

/** The stored Entry's Account is not among the user's Accounts (deleted); not closed, so the Entry stays editable (B2). Nothing is missing before the Accounts load, and a row with no Account on purpose has none to miss (ADR 0036). */
export function accountMissing(
  stored: { readonly accountId: string | null } | null,
  accounts: readonly Account[] | undefined,
): boolean {
  return (
    stored !== null &&
    stored.accountId !== null &&
    accounts !== undefined &&
    !accounts.some((account) => account.id === stored.accountId)
  );
}
