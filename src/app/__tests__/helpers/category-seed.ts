import type { Statement } from '@/db';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import type { AccountId, CategoryId, CivilDate, CurrencyCode, EntryId, MinorUnits } from '@/domain';

import { ONBOARDED } from './render-app';

const MONTHS = ['03', '04', '05', '06', '07', '08', '09', '10', '11'];

const row = (id: string, date: string, category: string, cents: number, over = {}) =>
  testEntry({
    id: id as EntryId,
    title: id,
    occurredOn: date as CivilDate,
    categoryId: category as CategoryId,
    amount: cents as MinorUnits,
    ...over,
  });

/** March to November 2026 (nine months), one Entry a month. */
const monthly = (name: string, category: string, cents: number) =>
  MONTHS.map((month) => row(`${name}-${month}`, `2026-${month}-05`, category, cents));

/**
 * Today is 12 Dec 2026. Spending began in March, so a 1-year average divides by 9. Groceries 354.00
 * against an average of 300.00; Dining Out 30.00 against 60.00; Utilities 90.00 a month but none in
 * December; Transport 40.00 with no history; Other Expense 2.00 (under 3%, so grey "Other"). Salary
 * 2,000.00 is the only income.
 */
export const CATEGORY_ENTRIES = [
  ...monthly('Groceries', 'cat-groceries', 30000),
  ...monthly('Dining', 'cat-dining-out', 6000),
  ...monthly('Power', 'cat-utilities', 9000),
  row('Groceries-dec', '2026-12-04', 'cat-groceries', 35400),
  row('Dining-dec', '2026-12-05', 'cat-dining-out', 3000),
  row('Bus-dec', '2026-12-06', 'cat-transport', 4000),
  row('Odds-dec', '2026-12-07', 'cat-other-expense', 200),
  row('Pay-dec', '2026-12-01', 'cat-salary', 200000, { direction: 'inflow' }),
];

export const CATEGORY_SEED: readonly Statement[] = [...ONBOARDED, ...entrySeed(CATEGORY_ENTRIES)];

const USD_ACCOUNT = 'acc-usd' as AccountId;
const USD = 'USD' as CurrencyCode;

/** `CATEGORY_SEED` plus one USD Entry: Transport 12.34 on 8 Dec in a USD Account. */
export const TWO_CURRENCIES: readonly Statement[] = [
  ...CATEGORY_SEED,
  accountStatement(testAccount({ id: USD_ACCOUNT, name: 'Dollars', currency: USD })),
  ...entrySeed([
    row('Fuel-usd', '2026-12-08', 'cat-transport', 1234, { accountId: USD_ACCOUNT, currency: USD }),
  ]),
];
