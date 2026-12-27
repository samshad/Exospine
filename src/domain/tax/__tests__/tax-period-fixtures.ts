import { HOME_BOOK_ID, parseTaxRate, type TaxTotalsGroup } from '../..';
import { category, day as date, USD } from '../../__tests__/standard-entry-fixtures';
import { bookId, catId as categoryId, money as m } from '../../budgets/__tests__/budget-fixtures';
import { must } from '../../entries/__tests__/transfer-fixtures';
import { book } from '../../recently-deleted/__tests__/fixtures';

export { bookId, categoryId, date };
export const rate = (text: string) => must(parseTaxRate(text));

export const home = book('home', { id: HOME_BOOK_ID, kind: 'personal', sortOrder: 0 });
export const shop = book('shop');
export const studio = book('studio', { sortOrder: 2 });
export const old = book('old', { isArchived: true, sortOrder: 3 });
/** A Book of a kind this app version does not know: in neither the figures nor the choices. */
export const odd = book('odd', { kind: 'unknown', sortOrder: 4 });
export const BOOKS = [home, studio, shop, old, odd];

export const CATEGORIES = [
  category('sales', { kind: 'income' }),
  category('supplies'),
  category('office'),
  category('paper', { parentId: categoryId('office') }),
];

type Over = Partial<Omit<TaxTotalsGroup, 'amount' | 'tax'>> & { amount: number; tax?: number };

/** An expense group in the shop; `hasTax` follows `tax` unless it is given. */
export const g = ({ amount, tax, ...over }: Over): TaxTotalsGroup => ({
  currency: USD,
  kind: 'standard',
  categoryKind: 'expense',
  direction: 'outflow',
  month: date('2026-07-01'),
  categoryId: categoryId('supplies'),
  subcategoryId: null,
  accountId: null,
  bookId: shop.id,
  taxLabel: null,
  taxRate: null,
  hasTax: tax !== undefined,
  count: 1,
  ...over,
  amount: m(amount),
  ...(tax === undefined ? {} : { tax: m(tax) }),
});

export const income = {
  categoryKind: 'income' as const,
  direction: 'inflow' as const,
  categoryId: categoryId('sales'),
};
