import type { LoanEditRefusal } from '@/domain';
import { TAX_EXCEEDS_TEXT } from '@/shared/lib/tax-exceeds-text';

import { saveFailedText } from './goal-messages';

const LOOK_FIRST = 'Look at the loan before you change it again.';

/**
 * Why a Loan edit was not saved. Tax above the amount says so; a deleted Loan says only that; a
 * Closed Account or a gone start row says which fields stay; every other refusal asks the person
 * to open the Loan again.
 */
export const loanNotSavedText = (name: string, { reason }: LoanEditRefusal): string => {
  if (reason === 'tax-exceeds-amount') return TAX_EXCEEDS_TEXT;
  if (reason === 'account-closed') {
    return `Couldn't save ${name}. Its account is closed, so the loan amount, lent or borrowed, where the money started and the currency can't be changed.`;
  }
  if (reason === 'start-row-gone') {
    return `Couldn't save ${name}. An entry added later now comes first on this loan, so the loan amount and the start date can't be changed.`;
  }
  return reason === 'gone'
    ? saveFailedText(name)
    : `Couldn't save ${name}. The loan changed meanwhile. Open it and make your change again.`;
};

/** The edit was sent, but reading back whether it was saved kept failing. */
export const loanSaveUncheckedText = (name: string): string =>
  `Couldn't check if ${name} was saved. ${LOOK_FIRST}`;

/** Of an edit that could not be checked and was found not saved later. */
export const loanEarlierNotSavedText = (name: string): string =>
  `An earlier change to ${name} was not saved. ${LOOK_FIRST}`;
