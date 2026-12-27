import { LoanRowUndoError } from '@/db';
import { goneTextFor, UndoGoneError } from '@/shared/lib/undo-gone';

import { loanUndoRefusedText, undoFailedText } from '../model/delete-messages';

/**
 * What the toast says when the Undo of a delete failed: the Loan rule that refused it, that what
 * was deleted is gone for good, or that it failed.
 */
export const undoFailedMessage = (error: unknown): string => {
  if (error instanceof UndoGoneError) return goneTextFor(error.items);
  return error instanceof LoanRowUndoError
    ? loanUndoRefusedText(error.refusal, error.items)
    : undoFailedText;
};
