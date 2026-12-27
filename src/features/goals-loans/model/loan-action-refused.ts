import { LOAN_SETTLED_TEXT, type LoanActionRefusal } from '@/domain';
import { refusalText } from '@/domain/loans/loan-pay-text';
import { CATEGORY_GONE_TEXT } from '@/shared/lib/category-gone-text';

import { LOAN_ACTION_FAILED_TEXT } from './loan-action-text';

/** Why a Forgive or a Respread was not written. */
export type NotWritten = LoanActionRefusal | 'not-recorded';

const NOT_FORGIVEN_TEXT = 'Nothing was forgiven.';
const NOT_RESPREAD_TEXT = 'Installments not respread.';
const LOAN_DELETED_TEXT = 'This loan was deleted.';

/** Of a try that could not be checked and was found not saved later: it may have been done again since. */
const earlierNotSavedText = (action: 'forgive' | 'respread'): string =>
  `An earlier try to ${action} this loan was not saved. Look at the loan before you do it again.`;
export const FORGIVE_EARLIER_NOT_SAVED_TEXT = earlierNotSavedText('forgive');
export const RESPREAD_EARLIER_NOT_SAVED_TEXT = earlierNotSavedText('respread');

/** What a refused Forgive says when no dialog is open to show the rest. */
export function forgiveNotDoneText(reason: NotWritten): string {
  switch (reason) {
    case 'left-changed':
      return `${NOT_FORGIVEN_TEXT} What is left on this loan has changed.`;
    case 'category-gone':
      return `${NOT_FORGIVEN_TEXT} ${CATEGORY_GONE_TEXT}`;
    case 'gone':
      return `${NOT_FORGIVEN_TEXT} ${LOAN_DELETED_TEXT}`;
    case 'settled':
      return `${NOT_FORGIVEN_TEXT} ${LOAN_SETTLED_TEXT}`;
    default:
      return LOAN_ACTION_FAILED_TEXT;
  }
}

/** The same in the open Forgive dialog, which says itself what was not done to a settled Loan. */
export const forgiveRefusedText = (reason: NotWritten): string =>
  reason === 'settled' ? LOAN_SETTLED_TEXT : forgiveNotDoneText(reason);

/** What a refused Respread says. */
export function respreadNotDoneText(reason: NotWritten): string {
  switch (reason) {
    case 'gone':
      return `${NOT_RESPREAD_TEXT} ${LOAN_DELETED_TEXT}`;
    case 'settled':
      return `${NOT_RESPREAD_TEXT} ${LOAN_SETTLED_TEXT}`;
    case 'already-respread':
      return refusalText({ failed: LOAN_ACTION_FAILED_TEXT }, reason, null);
    default:
      return LOAN_ACTION_FAILED_TEXT;
  }
}
