import {
  type Account,
  type AccountId,
  type CurrencyCode,
  type CurrencyInfo,
  parseAccountId,
  parseCivilDate,
  parseEntryId,
  utcMillis,
} from '@/domain';

import {
  initialTransferForm,
  type TransferBuildContext,
  type TransferForm,
} from '../model/transfer-form';

export function must<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error('fixture');
  return r.value;
}
export const USD = 'USD' as CurrencyCode;
export const usd: CurrencyInfo = {
  code: USD,
  name: 'US dollar',
  exponent: 2,
  isCustom: false,
};
export const acc = (id: string, over: Partial<Account> = {}): Account => ({
  id: must(parseAccountId(id)),
  name: id,
  type: 'checking',
  last4: null,
  currency: USD,
  defaultBookId: null,
  colour: null,
  sortOrder: 1,
  isDefault: false,
  isClosed: false,
  ...over,
});
export const day = must(parseCivilDate('2026-12-12'));
export const ctx: TransferBuildContext = {
  accounts: [acc('a'), acc('b'), acc('c', { isClosed: true })],
  books: [],
  viewedBook: undefined,
  fallbackCurrency: usd,
  currencyOf: () => usd,
  id: must(parseEntryId('out')),
  pairId: must(parseEntryId('in')),
  group: 'grp',
  now: utcMillis(1000),
  halves: null,
  convert: null,
};
export const form = (over: Partial<TransferForm> = {}): TransferForm => ({
  ...initialTransferForm({ today: day, fromId: 'a' as AccountId }),
  toId: 'b' as AccountId,
  amountText: '12.50',
  ...over,
});
