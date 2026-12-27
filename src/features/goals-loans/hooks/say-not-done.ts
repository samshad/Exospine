import type { LatePayment } from '@/db/loans';
import { LOAN_UNCHECKED_TEXT } from '@/domain/loans/loan-pay-text';
import { toast } from 'sonner';

import type { NotWritten } from '../model/loan-action-refused';
import { LOAN_ACTION_FAILED_TEXT } from '../model/loan-action-text';

/** Says why a Forgive, a Respread or Lend more was not done: an error only when it failed or is not known. */
export function sayNotDone(text: string): void {
  if (text === LOAN_ACTION_FAILED_TEXT || text === LOAN_UNCHECKED_TEXT) toast.error(text);
  else toast(text);
}

/**
 * `onLate` of a Forgive, a Respread or Lend more, heard also when its dialog or page was closed meanwhile.
 * Quiet when it was written. When the person was told before that it could not be checked, they may
 * have done it again since: `earlierNotSaved` then says that this earlier one was not saved.
 */
export const sayLate =
  (notDoneText: (reason: NotWritten) => string, earlierNotSaved: string) =>
  (result: LatePayment, saidUnchecked: boolean): void => {
    if (result.kind === 'done') return;
    if (saidUnchecked) {
      // Never planned again after `unchecked`, so no other refusal can come here.
      if (result.kind === 'not-recorded') toast.error(earlierNotSaved);
    } else if (result.kind === 'unchecked') sayNotDone(LOAN_UNCHECKED_TEXT);
    else sayNotDone(notDoneText(result.kind === 'refused' ? result.reason : result.kind));
  };
