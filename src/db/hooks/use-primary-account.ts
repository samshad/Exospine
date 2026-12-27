import { type AccountId, parseAccountId, preselectedAccountId } from '@/domain';
import { type UseMutationResult, useQuery, type UseQueryResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { saveKeys } from '../save/save-keys';
import { useDatabase } from './database-context';
import { usePlannedWrite, voidWrite } from './planned-write';
import { queryKeys } from './query-keys';
import { useAccounts } from './use-accounts';

const KEY = 'primaryAccountId';

/** The Primary Account on this Device; null when unset or unreadable. */
export function usePrimaryAccountId(): UseQueryResult<AccountId | null> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.devicePreference(KEY),
    queryFn: () => getDevicePreference(client, KEY),
    select: (text) => {
      const parsed = text === null ? null : parseAccountId(text);
      return parsed?.ok ? parsed.value : null;
    },
  });
}

export function useSetPrimaryAccount(): UseMutationResult<void, DbError, AccountId> {
  return usePlannedWrite(
    (id: AccountId) => voidWrite(saveKeys.preference(KEY), [setDevicePreferenceStatement(KEY, id)]),
    [queryKeys.devicePreference(KEY)],
  );
}

/** The Account a new Entry starts on: open Primary, else Default, else first open. */
export function usePreselectedAccountId(): AccountId | null {
  const accounts = useAccounts().data;
  const primary = usePrimaryAccountId().data ?? null;
  return accounts === undefined ? null : preselectedAccountId(accounts, primary);
}
