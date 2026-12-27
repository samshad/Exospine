import type { Account } from '@/domain';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { listAccounts } from '../repositories/accounts-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

export function useAccounts(): UseQueryResult<Account[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.accounts,
    queryFn: () => listAccounts(client),
  });
}
