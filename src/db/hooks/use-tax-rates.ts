import { useQuery } from '@tanstack/react-query';

import { listTaxRates } from '../repositories/tax-rates-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

/** Every Tax Rate, live and archived (a `UseQueryResult<TaxRateRecord[]>`). */
export function useTaxRates() {
  const { client } = useDatabase();
  return useQuery({ queryKey: queryKeys.taxRates, queryFn: () => listTaxRates(client) });
}
