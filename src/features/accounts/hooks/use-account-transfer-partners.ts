import { useAccountTransferPartnerIds } from '@/db';
import type { Account, AccountId, Entry } from '@/domain';
import { useMemo } from 'react';

/** Looks up the other Account's name for each Transfer group in the loaded Account Entries. */
export function useAccountTransferPartners(
  accountId: AccountId,
  entries: readonly Entry[] | null,
  accounts: readonly Account[] | undefined,
): ReadonlyMap<string, string> {
  const groups = useMemo(() => {
    if (entries === null) return [];
    const seen = new Set<string>();
    for (const entry of entries) {
      if (entry.kind === 'transfer' && entry.transferGroup !== null) {
        seen.add(entry.transferGroup);
      }
    }
    return [...seen].sort();
  }, [entries]);

  const partnerIds = useAccountTransferPartnerIds(accountId, groups);

  return useMemo(() => {
    const map = new Map<string, string>();
    if (partnerIds.data === undefined || accounts === undefined) return map;
    const names = new Map<AccountId, string>(accounts.map((a) => [a.id, a.name]));
    for (const [group, partnerId] of partnerIds.data) {
      const name = names.get(partnerId);
      if (name !== undefined) map.set(group, name);
    }
    return map;
  }, [partnerIds.data, accounts]);
}
