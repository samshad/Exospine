import { skipToken, type UseQueryResult } from '@tanstack/react-query';

import type { LoanFault, LoanId, LostLoan } from '@/domain';

import {
  type FaultyLoan,
  listLoanFaults,
  listLostLoans,
} from '../repositories/loan-faults-repository';
import { queryKeys } from './query-keys';
import { useLoanRead } from './use-loans';

/** Every Loan that is stored wrong, in Plan order, archived ones included; empty when all are right. */
export const useLoanFaults = (): UseQueryResult<FaultyLoan[]> =>
  useLoanRead(queryKeys.loanFaults(null), (client) => listLoanFaults(client), true);

/** What is stored wrong on one Loan; `null` data means nothing. Off while `id` is null. */
export const useLoanFault = (id: LoanId | null): UseQueryResult<LoanFault | null> =>
  useLoanRead(
    id === null ? [...queryKeys.loans, null, 'fault'] : queryKeys.loanFaults(id),
    id === null
      ? skipToken
      : async (client) => (await listLoanFaults(client, id))[0]?.fault ?? null,
    true,
  );

/** The payments that wait for a Loan that is gone, by Loan; empty for none. */
export const useLostLoans = (): UseQueryResult<LostLoan[]> =>
  useLoanRead(queryKeys.lostLoans, listLostLoans, true);
