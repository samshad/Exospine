import type { CurrencyCode } from '../money/currency-code';
import type { Account, AccountId } from './account';

/** "[name] ••[last4]" when the Account has last four digits, else just the name (02 §2.2). */
export function accountLabel(account: Pick<Account, 'name' | 'last4'>): string {
  return account.last4 === null || account.last4 === ''
    ? account.name
    : `${account.name} \u2022\u2022${account.last4}`;
}

export function accountLabels(accounts: readonly Account[]): Map<AccountId, string> {
  return new Map(accounts.map((account) => [account.id, accountLabel(account)]));
}

/** What an Entry with no Account shows. */
export const NO_ACCOUNT_TEXT = 'No account';

/** The label of an Entry's Account: "No account" when it has none, "Unknown account" when it is not loaded. */
export function labelFor(
  accountId: AccountId | null,
  labels: ReadonlyMap<AccountId, string>,
): string {
  if (accountId === null) return NO_ACCOUNT_TEXT;
  return labels.get(accountId) ?? 'Unknown account';
}

/** The hint under an Account picker that lists one currency only. */
export function onlyCurrencyAccountsText(code: CurrencyCode): string {
  return `Only ${code} accounts are shown.`;
}
