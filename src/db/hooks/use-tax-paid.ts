import { useQuery, useQueryClient } from '@tanstack/react-query';

import { listTaxPaid } from '../repositories/tax-settlement-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

const TAX_PAID_KEY = [...queryKeys.entries, 'tax-paid'];

/** What was paid for each filed period (`listTaxPaid`); every Entry write refreshes it. */
export function useTaxPaid(enabled = true) {
  const { client } = useDatabase();
  return useQuery({ queryKey: TAX_PAID_KEY, queryFn: () => listTaxPaid(client), enabled });
}

/**
 * Reads `useTaxPaid` again where a screen has read it, without watching it: for a write of a tax
 * payment from the lists and editors of Entries, which show nothing of it.
 */
export function useReadTaxPaidAgain(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => queryClient.refetchQueries({ queryKey: TAX_PAID_KEY });
}
