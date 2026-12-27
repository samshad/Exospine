import { type Account, parseAccountId } from '../../accounts/account';
import { type Book, HOME_BOOK_ID, parseBookId } from '../../books/book';
import { type Category, parseCategoryId } from '../../categories/category';
import { STARTER_CATEGORIES } from '../../categories/starter-categories';
import { parseCurrencyCode } from '../../money/currency-code';
import { mustOk } from './csv-reading-fixtures';

export { mustOk };

export const homeBook: Book = {
  id: HOME_BOOK_ID,
  name: 'Home',
  kind: 'personal',
  colour: null,
  icon: null,
  sortOrder: 0,
  isDefault: true,
  isArchived: false,
};

export function atRow<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`Missing item at index ${String(index)}`);
  return item;
}

export const usd = mustOk(parseCurrencyCode('USD'));
export const cad = mustOk(parseCurrencyCode('CAD'));
export const eur = mustOk(parseCurrencyCode('EUR'));

export const defaultCash: Account = {
  id: mustOk(parseAccountId('default')),
  name: 'Cash',
  type: 'cash',
  last4: null,
  currency: usd,
  defaultBookId: HOME_BOOK_ID,
  colour: null,
  sortOrder: 0,
  isDefault: true,
  isClosed: false,
};

export const closedCard: Account = {
  id: mustOk(parseAccountId('acc-closed')),
  name: 'Old Visa',
  type: 'credit-card',
  last4: '9999',
  currency: usd,
  defaultBookId: null,
  colour: null,
  sortOrder: 1,
  isDefault: false,
  isClosed: true,
};

export const archivedBook: Book = {
  id: mustOk(parseBookId('book-arch')),
  name: 'Old Biz',
  kind: 'business',
  colour: null,
  icon: null,
  sortOrder: 1,
  isDefault: false,
  isArchived: true,
};

export const starterCats: Category[] = STARTER_CATEGORIES.map((s) => ({
  id: s.id,
  name: s.name,
  kind: s.kind,
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: s.sortOrder,
  isArchived: false,
}));

export const archivedCat: Category = {
  id: mustOk(parseCategoryId('cat-arch')),
  name: 'Legacy',
  kind: 'expense',
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 99,
  isArchived: true,
};
