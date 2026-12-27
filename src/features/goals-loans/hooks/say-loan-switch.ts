import type { LateLoanSwitch, LoanSwitchResult } from '@/db/loans';
import type { EditorSession } from '@/shared/hooks/use-editor-session';
import { toastIfNotKept, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { toast } from 'sonner';

import { loanEarlierNotSavedText, loanSaveUncheckedText } from '../model/loan-save-text';

/** An Archive or Restore of a Loan, and its texts. */
interface LoanSwitch {
  readonly write: () => Promise<LoanSwitchResult>;
  readonly doneText: string;
  readonly failedText: string;
}

/** Archives or restores the Loan `name`: a plain toast once saved, else why not, unless it was kept. */
export function runLoanSwitch(
  run: EditorSession['run'],
  name: string,
  { write, doneText, failedText }: LoanSwitch,
): void {
  run(
    async () => {
      const { kind } = await write();
      const changed = new Error('The Loan was changed meanwhile.');
      if (kind === 'refused') throw changed;
      if (kind === 'unproved') throw new UncheckedSaveError(changed);
    },
    () => {
      toast(doneText);
    },
    (error) => {
      const unchecked = error instanceof UncheckedSaveError;
      toastIfNotKept(error, unchecked ? loanSaveUncheckedText(name) : failedText);
    },
  );
}

/** Of an Archive or Restore the Save Tracker kept. Quiet when it was saved. */
export const sayLateLoanSwitch = (name: string, failedText: string): LateLoanSwitch => ({
  onLate: ({ kind }, saidUnchecked) => {
    if (kind === 'unproved') toast.error(loanSaveUncheckedText(name));
    if (kind === 'refused') toast.error(saidUnchecked ? loanEarlierNotSavedText(name) : failedText);
  },
  onUnchecked: () => {
    toast.error(loanSaveUncheckedText(name));
  },
});
