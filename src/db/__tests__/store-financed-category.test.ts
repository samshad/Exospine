// @vitest-environment node
import {
  type CategoryId,
  EMPTY_FILTER,
  type Entry,
  ALL_BOOKS_SCOPE,
  type Loan,
  preTaxTotals,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { sqlContext } from '../hooks/use-filtered-entries';
import { filteredBreakdownGroups } from '../repositories/filtered-totals';
import { loanRow, loanStatement } from '../testing/loan-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { entrySeed } from '../testing/seeds';
import { blockOf, financedLoan, forceTax, START } from './financed-tax-setup';
import { business, COSTS, openStudio, SALES, STUDIO } from './tax-gap-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const GEAR = 'cat-gear' as CategoryId;

/** A financed Loan whose start row holds 150.00 tax; `row` changes what that row itself says. */
async function open(loan: Partial<Loan>, row: Partial<Entry> = {}, others: Entry[] = []) {
  const saved = financedLoan(loan);
  const start = loanRow('start', saved.id, 'loan-principal', 115000, {
    accountId: null,
    bookId: STUDIO,
    direction: 'inflow',
    occurredOn: START,
    ...row,
  });
  client = await openStudio(others, [
    ...categorySeed([testCategory({ id: GEAR, name: 'Gear', kind: 'expense', parentId: COSTS })]),
    loanStatement(saved),
    ...entrySeed([start]),
    forceTax('start', 15000),
  ]);
}

const groups = async () =>
  filteredBreakdownGroups(client, EMPTY_FILTER, await sqlContext(client, ALL_BOOKS_SCOPE));

describe('the Category and Side of a financed start (#710)', () => {
  it.each<[string, Partial<Loan>, Partial<Entry>, CategoryId | null, CategoryId | null]>([
    ['a main Category', {}, {}, COSTS, null],
    ['a Subcategory', { countedCategoryId: GEAR }, {}, COSTS, GEAR],
    ['no counted Category', { countedCategoryId: null }, {}, null, null],
    ['a deleted Category', { countedCategoryId: 'gone' as CategoryId }, {}, null, null],
    ['an Income Category', { countedCategoryId: SALES }, {}, SALES, null],
    ['a Direction out', {}, { direction: 'outflow' }, COSTS, null],
    ['a Category of its own', {}, { categoryId: SALES, subcategoryId: GEAR }, COSTS, null],
  ])('is an expense of tax only with %s', async (_, loan, row, main, sub) => {
    await open(loan, row);
    expect(await groups()).toEqual([
      expect.objectContaining({
        amount: 0,
        tax: 15000,
        categoryKind: 'expense',
        purchaseTax: true,
        categoryId: main,
        subcategoryId: sub,
        count: 1,
      }),
    ]);
    const block = await blockOf(client);
    expect(block?.figures).toMatchObject({ taxPaid: 15000, taxCollected: 0, totalIncome: 0 });
    expect(block?.categories).toEqual([
      expect.objectContaining({ categoryId: main, taxPaid: 15000, expensesPreTax: -15000 }),
    ]);
    expect(preTaxTotals(await groups())[0]).toMatchObject({ income: 0, expense: -15000 });
  });

  it('counts in an archived Business Book', async () => {
    await open({});
    await client.transaction([
      { sql: 'UPDATE books SET is_archived = 1 WHERE id = ?', params: [STUDIO] },
    ]);
    expect((await blockOf(client))?.figures.taxPaid).toBe(15000);
  });

  it('is one of the Entries before tax and leaves the rest of the row alone', async () => {
    await open({}, {}, [business('other', START, 'expense', 11500, 1500)]);
    const block = await blockOf(client);
    expect(block?.count).toBe(2);
    expect(block?.figures).toMatchObject({
      taxPaid: 16500,
      totalExpenses: 11500,
      expensesPreTax: -5000,
    });
  });
});
