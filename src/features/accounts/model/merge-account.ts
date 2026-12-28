import {
  type Account,
  type AccountId,
  checkMerge,
  type CurrencyCode,
  type TotalAmount,
} from '@/domain';
import { mergeConfirmBodyText } from '@/shared/lib/merge-texts';

import { lastFourText } from './last-four';

export interface MergeTargetOption {
  readonly account: Account;
  readonly lastFour: string | null;
  readonly balance: TotalAmount;
}

export const MERGE_FAILED_TEXT = 'Could not merge accounts';
/** Stands alone, without the title above. */
export const MERGE_UNCHECKED_TEXT =
  "Couldn't check if the merge was saved. Look at your accounts before you merge again.";

/** Why a refused merge was refused; `closedName` null: an Account is not there. */
export function mergeRefusalText({ closedName }: { readonly closedName: string | null }): string {
  return closedName === null ? 'The account no longer exists.' : `${closedName} is closed.`;
}

/** Open same-currency Accounts eligible to receive `source` Entries (02 §4.3.9). */
export function buildMergeTargets(
  source: Account,
  accounts: readonly Account[],
  summaries: ReadonlyMap<AccountId, { readonly balance: TotalAmount }>,
): MergeTargetOption[] {
  return accounts
    .filter((a) => checkMerge(source, a).ok)
    .map((account) => ({
      account,
      lastFour: account.last4 === null ? null : lastFourText(account.last4),
      balance: summaries.get(account.id)?.balance ?? 0,
    }));
}

export function mergePickerEmptyText(currency: CurrencyCode): string {
  return `No other open ${currency} accounts to merge into.`;
}

export function mergeConfirmBody(sourceName: string, targetName: string): string {
  return mergeConfirmBodyText('on', sourceName, targetName);
}

export function mergeConfirmTransferText(
  count: number,
  sourceName: string,
  targetName: string,
): string | null {
  if (count <= 0) return null;
  const noun = count === 1 ? 'transfer' : 'transfers';
  return `${String(count)} ${noun} between ${sourceName} and ${targetName} will be removed.`;
}
