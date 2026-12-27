import { useLendMore } from '@/db/loans';
import { type Loan, paymentSide } from '@/domain';

import { loanActionWords } from '../model/loan-action-text';
import type { LoanActionData } from '../model/loan-payment-form';
import { sayLate } from './say-not-done';
import { useLoanActionDialog } from './use-loan-payment';

/** The container of the Lend more / Borrow more dialog (a Flexible Loan only; the date may be any day). */
export function useLoanMore(loan: Loan, onClose: () => void): LoanActionData {
  const { notRecorded } = loanActionWords('more', loan.direction);
  // One text for every reason; also after "couldn't check", since it asks to look first.
  const more = useLendMore(sayLate(() => notRecorded, notRecorded));
  return useLoanActionDialog('more', loan, onClose, ({ amount, date, accountId }) =>
    more.mutateAsync({ loanId: loan.id, seen: paymentSide(loan), amount, date, accountId }),
  );
}
