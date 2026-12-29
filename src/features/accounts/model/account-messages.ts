import type { AccountProblem } from '@/domain';

export type AccountField = 'name' | 'last4' | 'balance' | 'asOf';

export const LOCKED_CURRENCY_REASON =
  "Currency can't change once the account is used. Close it and add a new one.";

/** The field a problem belongs under and its fixed text (issue #17); null when no field shows it. */
export function problemMessage(
  problem: AccountProblem,
): { field: AccountField; text: string } | null {
  switch (problem) {
    case 'name-required':
      return { field: 'name', text: 'Enter a name for the account.' };
    case 'last4-invalid':
      return { field: 'last4', text: 'Enter the last 4 digits, or leave it empty.' };
    case 'colour-invalid':
      return null;
  }
}

export function duplicateTitle(name: string, currency: string): string {
  return `You already have ${name} in ${currency}. Add another?`;
}

/** An empty "Counted balance": zero is a valid count there, so the M2.1 "above zero" text would mislead. */
export const COUNTED_EMPTY_TEXT = 'Enter the balance you counted.';

/** The label of the sign switch in Counted balance and Current balance. */
export const NEGATIVE_SWITCH_LABEL = 'Negative amount';

/** A typed minus: the sign belongs to the switch, not to the amount. */
export const NEGATIVE_TYPED_TEXT = `Type the amount without a minus sign and turn on ${NEGATIVE_SWITCH_LABEL}.`;

/** Shown with Retry when the Account or its details could not be read. */
export const DETAILS_LOAD_FAILED_TEXT = 'Could not load this Account.';

export const LOAD_FAILED_LIST_TEXT = 'Could not load your Accounts.';

/** A Closed Account's details: the action that opens them and the dialog's title. */
export const ACCOUNT_INFO_TEXT = 'Account info';

/** The action that edits an open Account and the dialog's title. */
export const EDIT_ACCOUNT_TEXT = 'Edit account';
