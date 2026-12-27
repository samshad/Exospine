import type { CurrencyCode } from '@/domain';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import {
  countCustomCurrencyUsage,
  listCustomCurrencies,
  type StoredCustomCurrency,
} from '../repositories/custom-currency-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

// In a file of its own: the app reads the list at its start, and saves only on the settings page.
export { type SaveCustomCurrencyInput, useSaveCustomCurrency } from './use-custom-currency-save';

/** Lists all user-defined Custom Currencies sorted by code. */
export function useCustomCurrencies(): UseQueryResult<StoredCustomCurrency[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.customCurrencies,
    queryFn: () => listCustomCurrencies(client),
  });
}

/** Counts what uses a Custom Currency code; idle while `code` is null. */
export function useCustomCurrencyUsage(code: CurrencyCode | null): UseQueryResult<number> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.entriesCustomCurrencyUsage(code ?? ''),
    queryFn: () => (code === null ? Promise.resolve(0) : countCustomCurrencyUsage(client, code)),
    enabled: code !== null,
  });
}
