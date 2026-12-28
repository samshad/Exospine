// @vitest-environment node
/** The totals SELECT counts the interest of a payment as `countedAmount` does (#805). */
import {
  ALL_BOOKS_SCOPE,
  type CategoryId,
  type CategoryKind,
  type CurrencyCode,
  EMPTY_FILTER,
  type Entry,
  filteredTotals,
  incomeExpenseTotals,
  type LoanId,
  type MinorUnits,
  toCountableEntry,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { scopeOnlyContext } from '../repositories/entry-filter-sql';
import {
  filteredBreakdownGroups,
  filteredCategoryMonthGroups,
  filteredDayTotalGroups,
  filteredMonthTotalGroups,
  filteredTotalGroups,
} from '../repositories/filtered-totals';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { AT_880, BANK, openInterestLoan } from './loan-action-setup';
import { made, openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const CTX = scopeOnlyContext(ALL_BOOKS_SCOPE);
const SPLITS = {
  total: filteredTotalGroups,
  day: filteredDayTotalGroups,
  month: filteredMonthTotalGroups,
  'month and Category': filteredCategoryMonthGroups,
  breakdown: filteredBreakdownGroups,
};

const amount = (n: number) => n as MinorUnits;
const PAY = 'cat-pay' as CategoryId;
const kindOf = (e: Entry): CategoryKind | null =>
  e.categoryId === null ? null : e.categoryId === PAY ? 'income' : 'expense';

const payment = (id: string, date: string, over: Partial<Entry> = {}) =>
  made(id, date, {
    kind: 'loan-payment',
    loanId: 'l1' as LoanId,
    amount: amount(88000),
    loanInterestAmount: amount(4667),
    ...over,
  });

const ROWS: Entry[] = [
  made('spent', '2026-12-02', { amount: amount(1200) }),
  made('refund', '2026-12-03', { amount: amount(300), direction: 'inflow' }),
  payment('interest', '2026-12-04'),
  payment('plain', '2026-12-05', { amount: amount(25000), loanInterestAmount: null }),
  payment('no-account', '2027-01-06', { accountId: null, loanInterestAmount: amount(500) }),
  payment('lent', '2027-01-07', { direction: 'inflow', categoryId: PAY }),
  payment('no-category', '2027-01-08', { categoryId: null }),
];

describe('totals of rows with and without interest', () => {
  it.each(Object.entries(SPLITS))('split by %s equal the shared rule', async (_name, read) => {
    client = await openLedger(ROWS);
    await client.transaction(categorySeed([testCategory({ id: PAY, kind: 'income' })]));
    const rule = incomeExpenseTotals(
      ROWS.map((e) => toCountableEntry(e, kindOf(e))),
      'realized',
    ).get('CAD' as CurrencyCode);
    // 1200 - 300 + 4667 + 25000 + 500 spent, 4667 received.
    expect(rule).toMatchObject({ income: 4667, expense: 31067 });
    const [sql] = filteredTotals(await read(client, EMPTY_FILTER, CTX));
    expect(sql).toMatchObject({ income: rule?.income, expense: rule?.expense, net: rule?.net });
  });
});

describe('the 12 payments of 880.00', () => {
  it.each([
    ['Borrowed', 'expense', 'expense'],
    ['Lent', 'income', 'income'],
  ] as const)('%s: count 560.00 of interest as %s', async (_name, side, kind) => {
    const direction = side === 'expense' ? 'borrowed' : 'lent';
    client = await openInterestLoan({ ...AT_880, direction });
    await client.transaction([
      { sql: 'UPDATE categories SET kind = ? WHERE id = ?', params: [kind, BANK] },
      {
        sql: `UPDATE entries SET status = 'posted' WHERE loan_id = 'loan-1' AND status = 'scheduled'`,
        params: [],
      },
    ]);
    const groups = await filteredCategoryMonthGroups(client, EMPTY_FILTER, CTX);
    const interest = groups.filter((group) => group.categoryId === BANK);
    expect(interest.reduce((sum, group) => sum + group.count, 0)).toBe(12);
    expect(filteredTotals(interest)[0]?.[side]).toBe(56000);
  });
});
