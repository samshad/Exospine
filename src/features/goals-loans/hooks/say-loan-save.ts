import type { LoanSaveResult } from '@/db/loans';
import type { LoanEditRefusal } from '@/domain';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { toast } from 'sonner';

import {
  loanEarlierNotSavedText,
  loanNotSavedText,
  loanSaveUncheckedText,
} from '../model/loan-save-text';
import { saveFailedText } from '../model/goal-messages';

/** A Loan edit that was refused: it keeps the editor open with what was typed. */
class LoanEditRefusedError extends Error {
  readonly refusal: LoanEditRefusal;
  constructor(refusal: LoanEditRefusal) {
    super(`Loan edit refused: ${refusal.reason}.`);
    this.refusal = refusal;
  }
}

/** Turns a refusal into a rejection, for the press the editor waits on. */
export async function savedOrThrow(
  saving: Promise<LoanSaveResult | { readonly kind: 'sent' }>,
): Promise<void> {
  const result = await saving;
  if (result.kind === 'refused') throw new LoanEditRefusedError(result.refusal);
}

/** What the editor of the Loan `name` says when its Save failed. */
export const loanFailedText =
  (name: string) =>
  (error: unknown): string => {
    if (error instanceof UncheckedSaveError) return loanSaveUncheckedText(name);
    if (error instanceof LoanEditRefusedError) return loanNotSavedText(name, error.refusal);
    return saveFailedText(name);
  };

/**
 * Of an edit the Save Tracker kept, heard also when its editor was closed meanwhile. Quiet when it
 * was saved, or when nothing proves that it was not. Never planned again once it could not be
 * checked, so what follows then is said as an earlier change: the person may have made it again.
 */
export const sayLateLoanSave =
  (name: string) =>
  (result: LoanSaveResult, saidUnchecked: boolean): void => {
    if (result.kind !== 'refused') return;
    toast.error(
      saidUnchecked ? loanEarlierNotSavedText(name) : loanNotSavedText(name, result.refusal),
    );
  };

export const sayLoanSaveUnchecked = (name: string) => (): void => {
  toast.error(loanSaveUncheckedText(name));
};
