import { useLoanFault } from '@/db/loans';
import type { LoanId } from '@/domain';

/** Two sets of Installments wait on the Loan. False while that is being read, or could not be. */
export const useLoanDoubled = (id: LoanId | null): boolean =>
  useLoanFault(id).data?.kind === 'doubled';
