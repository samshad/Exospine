import type { AccountId, CivilDate, Entry, Period, TotalAmount, UsageCounts } from '@/domain';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import {
  type AccountSummary,
  countTransfersBetweenAccounts,
  getAccountBalanceOn,
  getAccountUsage,
  listAccountPeriodEntries,
  listAccountSummaries,
  listAccountTransferPartnerIds,
} from '../repositories/account-stats-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

export function useAccountSummaries(): UseQueryResult<Map<AccountId, AccountSummary>> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.accountSummaries,
    queryFn: () => listAccountSummaries(client),
  });
}

export function useAccountBalanceOn(id: AccountId, date: CivilDate): UseQueryResult<TotalAmount> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.accountBalanceOn(id, date),
    queryFn: () => getAccountBalanceOn(client, id, date),
  });
}

export function useAccountPeriodEntries(id: AccountId, period: Period): UseQueryResult<Entry[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.accountEntries(id, period.from, period.to),
    queryFn: () => listAccountPeriodEntries(client, id, period),
  });
}

export function useAccountUsage(id: AccountId): UseQueryResult<UsageCounts> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.accountUsage(id),
    queryFn: () => getAccountUsage(client, id),
  });
}

export function useAccountTransferPartnerIds(
  id: AccountId,
  groups: readonly string[],
): UseQueryResult<Map<string, AccountId>> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.accountTransferPartners(id, groups),
    enabled: groups.length > 0,
    queryFn: () => listAccountTransferPartnerIds(client, id, groups),
  });
}

export function useTransfersBetweenAccountsCount(
  sourceId: AccountId,
  targetId: AccountId | null,
): UseQueryResult<number> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.accountTransferPairCount(sourceId, targetId),
    enabled: targetId !== null,
    queryFn: () =>
      targetId === null ? 0 : countTransfersBetweenAccounts(client, sourceId, targetId),
  });
}
