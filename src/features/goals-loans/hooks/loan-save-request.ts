import type { useCreateLoan, useSaveLoan } from '@/db/loans';
import type { Loan } from '@/domain';

import { loanFailedText, savedOrThrow } from './say-loan-save';

type NewLoanInput = Parameters<ReturnType<typeof useCreateLoan>['mutateAsync']>[0];

/** What the editor's Save sends for a Loan that passed its checks: a new one, or an edit. */
export function loanSaveRequest(
  input: NewLoanInput & { readonly loan: Loan },
  how: {
    readonly isNew: boolean;
    readonly create: ReturnType<typeof useCreateLoan>;
    readonly save: ReturnType<typeof useSaveLoan>;
    /** The row the form speaks of, null for none; only an edit asks. */
    readonly startRowId: string | null;
  },
) {
  const { isNew, create, save, startRowId } = how;
  return {
    write: () =>
      isNew ? create.mutateAsync(input) : savedOrThrow(save.mutateAsync({ ...input, startRowId })),
    failedText: loanFailedText(input.loan.name),
  };
}
