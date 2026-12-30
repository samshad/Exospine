import type { CurrencyCode } from '@/domain';
import { type UseMutationResult, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useEffect } from 'react';

import type { DbError } from '../client/db-client';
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

// Loaded on demand, to keep the first-run statements out of the main chunk.
const loadFirstRun = () => import('../repositories/first-run-repository');

/** Saves the Main Currency and creates the "Cash" Account and Starter Categories in one step. */
export function useConfirmMainCurrency(): UseMutationResult<void, DbError, CurrencyCode> {
  // Loaded ahead of the press, so a device that goes offline on this page can still confirm.
  // A failure here is silent: the press loads again and reports its own.
  useEffect(() => {
    loadFirstRun().catch(() => undefined);
  }, []);
  return usePlannedWrite(
    async (code: CurrencyCode, now) => {
      const { confirmMainCurrencyStatements } = await loadFirstRun();
      return voidWrite(saveKeys.confirmMainCurrency, confirmMainCurrencyStatements(code, now));
    },
    [queryKeys.mainCurrency, queryKeys.accounts, queryKeys.categories],
  );
}
