import { announceLateUndo } from '@/components/domain/announce-loan-payment';
import { holdLoanUndo } from '@/components/domain/held-entries';
import { useUndoLoanAction } from '@/db/loans';
import type { LoanId, LoanUndo } from '@/domain';
import { LOAN_UNCHECKED_TEXT, LOAN_UNDO_FAILED_TEXT } from '@/domain/loans/loan-pay-text';
import { showUndoToast } from '@/shared/lib/undo-toast';
import { toast } from 'sonner';

import { loanUndoOutcomeText } from '../model/loan-undo-text';

/**
 * Says what a written Loan action did, with an Undo button for the 5-second window (stories 88,
 * 89). Undo runs once; a refusal (already undone, or a row changed since) says why, a failed
 * write says nothing was changed (quiet while the Save Tracker retries it), and one that could
 * not be checked says that, now or later. Call the result from
 * `mutateAsync().then`, after the editor closed.
 */
export function useLoanUndoToast(): (message: string, loanId: LoanId, undo: LoanUndo) => void {
  const undoAction = useUndoLoanAction(announceLateUndo);
  return (message, loanId, undo) => {
    showUndoToast(message, {
      failedMessage: LOAN_UNDO_FAILED_TEXT,
      uncheckedMessage: LOAN_UNCHECKED_TEXT,
      undo: async () => {
        const written = holdLoanUndo(loanId, undo, undoAction.mutateAsync(undo));
        const text = loanUndoOutcomeText(await written);
        if (text !== null) toast(text);
      },
    });
  };
}
