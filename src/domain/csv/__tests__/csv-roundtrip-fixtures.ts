import { parseAccountId, type Account } from '../../accounts/account';
import { HOME_BOOK_ID, parseBookId, type Book } from '../../books/book';
import { parseCategoryId, type Category } from '../../categories/category';
import { parseCivilDate } from '../../dates/civil-date';
import { utcMillis } from '../../dates/instant';
import { parseEntryId, type Entry } from '../../entries/entry';
import { parseCurrencyCode } from '../../money/currency-code';
import { minorUnits } from '../../money/money';
import { parseTaxRate } from '../../tax/tax-rate';
import { cad, homeBook, mustOk, usd } from './csv-import-plan-fixtures';

export { cad, homeBook, mustOk, usd };

export const jpy = mustOk(parseCurrencyCode('JPY'));

export const checking: Account = {
  id: mustOk(parseAccountId('acc-chk')),
  name: 'Main Checking',
  type: 'credit-card',
  last4: '1234',
  currency: usd,
  defaultBookId: HOME_BOOK_ID,
  colour: 0xff112233,
  sortOrder: 0,
  isDefault: false,
  isClosed: false,
};

export const wallet: Account = {
  id: mustOk(parseAccountId('acc-wal')),
  name: 'Tokyo Wallet',
  type: 'digital-wallet',
  last4: null,
  currency: jpy,
  defaultBookId: null,
  colour: null,
  sortOrder: 1,
  isDefault: false,
  isClosed: false,
};

export const bizBook: Book = {
  id: mustOk(parseBookId('biz-1')),
  name: 'Studio',
  kind: 'business',
  colour: null,
  icon: null,
  sortOrder: 1,
  isDefault: false,
  isArchived: false,
};

export const foodCat: Category = {
  id: mustOk(parseCategoryId('cat-food')),
  name: 'Food',
  kind: 'expense',
  parentId: null,
  colour: 0xffaabbcc,
  icon: 'utensils',
  emoji: '🍽️',
  sortOrder: 0,
  isArchived: false,
};

export const coffeeSub: Category = {
  id: mustOk(parseCategoryId('cat-coffee')),
  name: 'Coffee',
  kind: 'expense',
  parentId: foodCat.id,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 1,
  isArchived: false,
};

export const newerStandard: Entry = {
  id: mustOk(parseEntryId('e-2')),
  accountId: checking.id,
  categoryId: foodCat.id,
  subcategoryId: coffeeSub.id,
  kind: 'standard',
  direction: 'outflow',
  status: 'posted',
  amount: mustOk(minorUnits(1150)),
  currency: usd,
  occurredOn: mustOk(parseCivilDate('2026-12-05')),
  timeOfDay: 9 * 3600 + 5 * 60 + 30,
  title: '=Coffee Shop',
  note: 'Morning latte',
  bookId: bizBook.id,
  taxRateId: 'tr-1',
  taxLabel: 'HST',
  taxRate: mustOk(parseTaxRate('15')),
  taxAmount: mustOk(minorUnits(150)),
  taxIsManual: true,
  equivalentAmount: mustOk(minorUnits(1600)),
  equivalentCurrency: cad,
  transferGroup: null,
  loanId: null,
  goalId: null,
  manualBudgetId: 'b-1',
  excludedBudgetIds: ['b-2', 'b-3'],
  scheduleKind: null,
  dueOn: null,
  repeatEvery: null,
  repeatUnit: null,
  repeatEndOn: null,
  nextOccurrenceCreated: false,
  seriesId: null,
  seriesOn: null,
  seriesDay: null,
  taxFilingId: null,
  goalTakesOut: false,
  loanInterestAmount: null,
  createdAt: utcMillis(2000),
  updatedAt: utcMillis(2000),
};

export const olderTransfer: Entry = {
  id: mustOk(parseEntryId('e-1')),
  accountId: wallet.id,
  categoryId: null,
  subcategoryId: null,
  kind: 'transfer',
  direction: 'inflow',
  status: 'posted',
  amount: mustOk(minorUnits(1500)),
  currency: jpy,
  occurredOn: mustOk(parseCivilDate('2026-12-01')),
  timeOfDay: null,
  title: 'ATM',
  note: '',
  bookId: homeBook.id,
  taxRateId: null,
  taxLabel: null,
  taxRate: null,
  taxAmount: null,
  taxIsManual: false,
  equivalentAmount: null,
  equivalentCurrency: null,
  transferGroup: 'tg-1',
  loanId: null,
  goalId: null,
  manualBudgetId: null,
  excludedBudgetIds: [],
  scheduleKind: null,
  dueOn: null,
  repeatEvery: null,
  repeatUnit: null,
  repeatEndOn: null,
  nextOccurrenceCreated: false,
  seriesId: null,
  seriesOn: null,
  seriesDay: null,
  taxFilingId: null,
  goalTakesOut: false,
  loanInterestAmount: null,
  createdAt: utcMillis(1000),
  updatedAt: utcMillis(1000),
};

export const scheduledCorrection: Entry = {
  ...olderTransfer,
  id: mustOk(parseEntryId('e-3')),
  kind: 'balance-correction',
  status: 'skipped',
  occurredOn: mustOk(parseCivilDate('2026-12-10')),
  transferGroup: null,
  scheduleKind: 'repeating',
  dueOn: mustOk(parseCivilDate('2026-12-10')),
  repeatEvery: 2,
  repeatUnit: 'monthly',
  repeatEndOn: mustOk(parseCivilDate('2027-12-10')),
  nextOccurrenceCreated: true,
  seriesId: 'ser-1',
  seriesOn: mustOk(parseCivilDate('2026-12-10')),
  seriesDay: 10,
};
