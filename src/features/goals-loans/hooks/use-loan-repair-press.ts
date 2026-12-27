import {
  type LateLoanRepair,
  type LateLoanRepairUndo,
  type LoanRepairUndo,
  useRepairLoan,
  useUndoLoanRepair,
} from '@/db/loans';
import type { LoanId, SetOption } from '@/domain';
import { LOAN_UNCHECKED_TEXT, LOAN_UNDO_FAILED_TEXT } from '@/domain/loans/loan-pay-text';
import { showUndoToast } from '@/shared/lib/undo-toast';
import { toast } from 'sonner';

import {
  LOAN_CHANGED_TEXT,
  removedText,
  REPAIR_UNDO_CHANGED_TEXT,
} from '../model/loan-repair-text';
import { sayNotDone } from './say-not-done';
import { useNoticePress } from './use-notice-press';

/** Says what became of the Undo, now or late; quiet when it was done, as the notice is back. */
function sayUndone({ kind }: LateLoanRepairUndo): void {
  if (kind === 'changed') toast(REPAIR_UNDO_CHANGED_TEXT);
  else if (kind === 'not-saved') toast.error(LOAN_UNDO_FAILED_TEXT);
  else if (kind === 'unchecked') toast.error(LOAN_UNCHECKED_TEXT);
}

export interface LoanRepairPress {
  /** Also while the Save Tracker keeps the write. */
  readonly saving: boolean;
  /** Removes the Installments that `seen` does not keep. */
  readonly remove: (seen: SetOption) => void;
}

/** Container for "Remove the other Installments" on a doubled Loan, with its Undo (#663). */
export function useLoanRepairPress(loanId: LoanId): LoanRepairPress {
  const undoRepair = useUndoLoanRepair(sayUndone);
  const offerUndo = (undo: LoanRepairUndo) => {
    showUndoToast(removedText(undo.rowsGone.length), {
      failedMessage: LOAN_UNDO_FAILED_TEXT,
      uncheckedMessage: LOAN_UNCHECKED_TEXT,
      undo: async () => {
        sayUndone(await undoRepair.mutateAsync(undo));
      },
    });
  };
  // A Loan that was mended meanwhile has nothing to say: its notice just goes.
  const say = (result: LateLoanRepair) => {
    if (result.kind === 'written') offerUndo(result.undo);
    else if (result.kind === 'changed') sayNotDone(LOAN_CHANGED_TEXT);
    else if (result.kind === 'unchecked') sayNotDone(LOAN_UNCHECKED_TEXT);
  };
  const { saving, press } = useNoticePress(useRepairLoan(say), say);
  return {
    saving,
    remove: (seen) => {
      press({ loanId, seen });
    },
  };
}
