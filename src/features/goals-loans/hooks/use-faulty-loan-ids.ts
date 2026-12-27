import { useLoanFaults } from '@/db/loans';
import type { LoanId } from '@/domain';
import { useMemo } from 'react';

/** The Loans that are stored wrong, by one read for all. Empty while it is read, or could not be. */
export function useFaultyLoanIds(): ReadonlySet<LoanId> {
  const { data } = useLoanFaults();
  return useMemo(() => new Set(data?.map(({ loan }) => loan.id)), [data]);
}
