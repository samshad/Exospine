import {
  type Account,
  type AccountId,
  type Book,
  type BookId,
  buildCurrencyRegistry,
  type Category,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  DEFAULT_FORMATTING_SETTINGS,
} from '@/domain';
import type { FormattingContextValue } from '@/components/domain';

const registry = (() => {
  const r = buildCurrencyRegistry([]);
  if (!r.ok) throw new Error(r.error);
  return r.value;
})();

export const FORMATTING: FormattingContextValue = {
  settings: DEFAULT_FORMATTING_SETTINGS,
  marks: { decimal: '.', thousands: ',' },
  olderMarks: { decimal: '.', thousands: ',' },
  ready: true,
  currencies: registry.all(),
  registry,
  findCurrency: (code) => {
    const found = registry.find(code);
    if (!found.ok) throw new Error(found.error);
    return found.value;
  },
};

export const TODAY = '2026-12-12' as CivilDate;
export const BOOK = 'home' as BookId;
export const usd = 'USD' as CurrencyCode;

export const book = (archived = false): Book => ({
  id: BOOK,
  name: 'Home',
  kind: 'personal',
  colour: null,
  icon: null,
  sortOrder: 1,
  isDefault: true,
  isArchived: archived,
});

export const account = (id: string, name: string, currency = 'USD'): Account => ({
  id: id as AccountId,
  name,
  type: 'checking',
  last4: null,
  currency: currency as CurrencyCode,
  defaultBookId: null,
  colour: null,
  sortOrder: 1,
  isDefault: false,
  isClosed: false,
});

export const category = (id: string, name: string, kind: 'income' | 'expense'): Category => ({
  id: id as CategoryId,
  name,
  kind,
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 1,
  isArchived: false,
});
