import { nameKey } from '../name-key';
import type { Account, AccountId } from './account';
import type { AccountDraft } from './account-validation';

/** What makes two Account names the same: case and outer spaces do not count. */
export const accountNameKey = nameKey;

/** An open Account, other than the one being edited, with the same currency and name. */
export function findDuplicateAccount(
  draft: Pick<AccountDraft, 'name' | 'currency'>,
  accounts: readonly Account[],
  editingId: AccountId | null,
): Account | null {
  const currency = draft.currency.toUpperCase();
  return (
    accounts.find(
      (a) =>
        !a.isClosed &&
        a.id !== editingId &&
        a.currency === currency &&
        accountNameKey(a.name) === accountNameKey(draft.name),
    ) ?? null
  );
}
