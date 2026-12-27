import type { CurrencyCode } from '@/domain';
import { type UseMutationResult, useQuery, type UseQueryResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { confirmMainCurrencyStatements } from '../repositories/first-run-repository';
import { getMainCurrency } from '../repositories/settings-repository';
import { useDatabase } from './database-context';
import { saveKeys } from '../save/save-keys';
import { usePlannedWrite, voidWrite } from './planned-write';
import { queryKeys } from './query-keys';

export function useMainCurrency(): UseQueryResult<CurrencyCode | null> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.mainCurrency,
    queryFn: () => getMainCurrency(client),
  });
}

/** Saves the Main Currency and creates the "Cash" Account and Starter Categories in one step. */
export function useConfirmMainCurrency(): UseMutationResult<void, DbError, CurrencyCode> {
  return usePlannedWrite(
    (code: CurrencyCode, now) =>
      voidWrite(saveKeys.confirmMainCurrency, confirmMainCurrencyStatements(code, now)),
    [queryKeys.mainCurrency, queryKeys.accounts, queryKeys.categories],
  );
}
