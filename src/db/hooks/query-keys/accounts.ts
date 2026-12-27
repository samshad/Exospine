import type { AccountId, CivilDate, Period } from '@/domain';

export const accountKeys = {
  accounts: ['accounts'] as const,
  accountSummaries: ['accounts', 'summaries'] as const,
  accountBalanceOn: (id: AccountId, date: CivilDate) => ['accounts', 'balance', id, date] as const,
  accountEntries: (id: AccountId, from: Period['from'], to: Period['to']) =>
    ['accounts', 'entries', id, from, to] as const,
  accountTransferPairCount: (sourceId: AccountId, targetId: AccountId | null) =>
    ['accounts', 'transfer-pair-count', sourceId, targetId] as const,
  accountTransferPartners: (id: AccountId, groups: readonly string[]) =>
    ['accounts', 'transfer-partners', id, ...groups] as const,
  accountCounted: (today: CivilDate) => ['accounts', 'counted', today] as const,
  accountUsage: (id: AccountId) => ['accounts', 'usage', id] as const,
};
