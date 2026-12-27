import { useLoan, useRespreadLoan } from '@/db/loans';
import { type LoanId, loanActionsOffered } from '@/domain';
import { LOAN_UNCHECKED_TEXT } from '@/domain/loans/loan-pay-text';
import { useKeptSave } from '@/shared/hooks/use-kept-save';
import { useWriteOnce } from '@/shared/hooks/use-write-once';
import { toastIfNotKept, UncheckedSaveError } from '@/shared/lib/retrying-save';

import { RESPREAD_EARLIER_NOT_SAVED_TEXT, respreadNotDoneText } from '../model/loan-action-refused';
import { LOAN_ACTION_FAILED_TEXT, RESPREAD_DONE_TEXT } from '../model/loan-action-text';
import { sayLate, sayNotDone } from './say-not-done';
import { useLoanDoubled } from './use-loan-doubled';
import { useLoanUndoToast } from './use-loan-undo';

export interface RespreadData {
  /** True only on an open, unarchived Installments Loan with one set waiting; the page shows "Respread" only then. */
  readonly offered: boolean;
  /** Also while the Save Tracker keeps the write. */
  readonly saving: boolean;
  readonly respread: () => void;
}

/** Container for "Respread": rebuilds the waiting Installments from the soonest due date (story 90). */
export function useLoanRespread(loanId: LoanId): RespreadData {
  const stored = useLoan(loanId).data ?? null;
  const doubled = useLoanDoubled(loanId);
  const write = useRespreadLoan(sayLate(respreadNotDoneText, RESPREAD_EARLIER_NOT_SAVED_TEXT));
  const announce = useLoanUndoToast();
  const once = useWriteOnce();
  const { kept, keep } = useKeptSave();
  const saving = write.isPending || kept;
  return {
    offered: stored !== null && loanActionsOffered(stored.loan, stored.settled, doubled).respread,
    saving,
    respread: () => {
      if (saving) return;
      once(() => write.mutateAsync({ loanId }))
        ?.then((result) => {
          if (result.kind === 'done') announce(RESPREAD_DONE_TEXT, loanId, result.undo);
          else sayNotDone(respreadNotDoneText(result.reason));
        })
        .catch((error: unknown) => {
          if (error instanceof UncheckedSaveError) sayNotDone(LOAN_UNCHECKED_TEXT);
          else if (!keep(error)) toastIfNotKept(error, LOAN_ACTION_FAILED_TEXT);
        });
    },
  };
}
