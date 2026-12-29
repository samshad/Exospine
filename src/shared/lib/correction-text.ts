export const CORRECTION_FAILED_TEXT = "Couldn't save the correction.";

/** The name of the Balance Corrections figure and of its counting switch. */
export const BALANCE_CORRECTIONS_TEXT = 'Balance corrections';

/** Beside the button that is off while a change waits and nothing has failed. */
export const CORRECTION_WAITS_TEXT =
  'A change is still being saved. You can correct the balance once it is saved.';

/** Why a correction was not written. */
export const CORRECTION_REFUSED_TEXT = {
  'balance-changed':
    'The balance changed before your correction was saved. Nothing was written. Check the new balance and save again.',
  'account-changed':
    'The account or its book changed before your correction was saved. Nothing was written. Check the account and save again.',
  'account-unavailable':
    'This account was closed or removed before your correction was saved. Nothing was written.',
} as const;

export const CORRECTION_UNCHECKED_TEXT =
  "Couldn't check if this was saved. Look at this account before you do it again.";

/** Said after `CORRECTION_UNCHECKED_TEXT`, once it is known that it was not written. */
export const CORRECTION_EARLIER_NOT_SAVED_TEXT = 'An earlier correction was not saved.';

/** Written, but the Account was deleted or merged away since. */
export const CORRECTION_SAVED_GONE_TEXT =
  'Your correction was saved, but this account is no longer here.';

/** `amountText`: the Account's stored balance; null when it could not be read. */
export function correctionSavedText(amountText: string | null): string {
  return amountText === null ? 'Balance corrected' : `Balance corrected \u2014 ${amountText}`;
}
