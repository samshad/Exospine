import type { QueryClient, QueryKey } from '@tanstack/react-query';

import { queryKeys } from './query-keys';

/** What an Entry write refreshes: Entry lists, the Account balances and the Loan amounts derived from them. */
export const LEDGER_REFRESH: readonly QueryKey[] = [
  queryKeys.entries,
  queryKeys.accounts,
  queryKeys.loans,
];

/** Refreshes what a ledger write changes, after Installments were paid outside the read-then-write. */
export const refreshLedger = (queryClient: QueryClient): Promise<unknown> =>
  Promise.all(LEDGER_REFRESH.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
