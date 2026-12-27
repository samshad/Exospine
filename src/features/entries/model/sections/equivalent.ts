import {
  EMPTY_EQUIVALENT,
  type EquivalentDraft,
  formatAmount,
  keepEquivalentOnAccountChange,
  parseEquivalent,
} from '@/domain';

import { equivalentMessage } from '../entry-messages';
import type { SectionModel } from './section-model';

/** What an Entry was worth in another currency: one slice, both parts together (story 1). */
export const equivalentSection: SectionModel<
  EquivalentDraft,
  'equivalentAmount' | 'equivalentCurrency',
  never
> = {
  id: 'equivalent',
  forms: 'entry',
  slot: 'afterAmount',
  row: 3,
  place: 0,
  fields: ['equivalentAmount', 'equivalentCurrency'],
  focusTarget: '#entry-equivalent-amount',
  start(stored, ctx) {
    const amount = stored?.equivalentAmount ?? null;
    const currency = stored?.equivalentCurrency ?? null;
    if (stored === null || amount === null || currency === null) return EMPTY_EQUIVALENT;
    const info = ctx.currencyByCode(currency) ?? ctx.currencyByCode(stored.currency);
    if (info === undefined) return EMPTY_EQUIVALENT;
    return { amountText: formatAmount(amount, info, ctx.marks), currency };
  },
  dirty: (slice, initial) =>
    slice.amountText !== initial.amountText || slice.currency !== initial.currency,
  validate(slice, _core, ctx) {
    const parsed = parseEquivalent(slice, ctx.currency.code, ctx.currencyByCode, ctx.marks);
    if (parsed.ok) return {};
    const code = slice.currency;
    const currency = code === null ? null : ctx.currencyByCode(code);
    return { equivalent: equivalentMessage(parsed.error, currency, ctx.marks) };
  },
  patch(slice, _core, _answer, ctx) {
    const parsed = parseEquivalent(slice, ctx.currency.code, ctx.currencyByCode, ctx.marks);
    const value = parsed.ok ? parsed.value : null;
    return { equivalentAmount: value?.amount ?? null, equivalentCurrency: value?.currency ?? null };
  },
  react(slice, before, after, ctx) {
    if (before.form !== 'entry' || after.form !== 'entry') return slice;
    if (before.core.accountId === after.core.accountId) return slice;
    const account = ctx.accounts.find((a) => a.id === after.core.accountId);
    return account === undefined ? slice : keepEquivalentOnAccountChange(slice, account);
  },
  next: () => EMPTY_EQUIVALENT,
};
