import { useQuery } from '@tanstack/react-query';

import { hasAnyTaxFilings, listTaxFilings } from '../repositories/tax-filings-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

/** Every Tax Filing (a `UseQueryResult<TaxFiling[]>`); a failed read is its error. */
export function useTaxFilings() {
  const { client } = useDatabase();
  return useQuery({ queryKey: queryKeys.taxFilings, queryFn: () => listTaxFilings(client) });
}

/** Whether the Device holds any Tax Filing at all; refreshed with every refresh of the filings. */
export function useHasAnyTaxFilings() {
  const { client } = useDatabase();
  return useQuery({
    queryKey: [...queryKeys.taxFilings, 'any'],
    queryFn: () => hasAnyTaxFilings(client),
  });
}
