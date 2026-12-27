/**
 * What "Make it a tax payment" (#706) does to the money the app shows, and to the stored row in
 * currencies of 0 and 3 decimals.
 */
import {
  type AccountId,
  type BudgetId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type EntryId,
  type MinorUnits,
  parseTaxRate,
} from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { getAccountBalanceOn } from '../repositories/account-stats-repository';
import { budgetTotals } from '../repositories/budget-totals-repository';
import { listTaxPaid } from '../repositories/tax-settlement-repository';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { entrySeed } from '../testing/seeds';
import {
  type ConvertApp,
  converted,
  expense,
  FILING,
  openConvert,
  withoutStamp,
} from './tax-convert-setup';
import { ledgerTotals, Q1, Q2, returnFigures } from './tax-gap-setup';

const APRIL = { from: '2026-04-01' as CivilDate, to: '2026-04-30' as CivilDate };

async function make(app: ConvertApp, row = expense()) {
  const result = await act(() => app.make({ entry: row, filingId: FILING }));
  if (result.kind !== 'made') throw new Error('not made');
  return result.undo;
}

const budget = (id: string, over: Parameters<typeof testBudget>[0]) =>
  testBudget({ id: id as BudgetId, name: id, bookId: expense().bookId, ...over });
const LINKED = budget('linked', { kind: 'manual' });
const BY_CATEGORY = budget('by-category', { includedCategoryIds: ['food' as CategoryId] });

const rate = parseTaxRate('15');
const taxed = (id: string, category: string, cents: number, tax: number) =>
  expense({
    id: id as EntryId,
    categoryId: category as CategoryId,
    direction: category === 'sales' ? 'inflow' : 'outflow',
    amount: cents as MinorUnits,
    taxRate: rate.ok ? rate.value : null,
    taxAmount: tax as MinorUnits,
  });

/** A sale and another cost, both with tax, so that "before tax" differs from "with tax". */
const AROUND = [
  ...categorySeed([
    testCategory({ id: 'sales' as CategoryId, name: 'Sales', kind: 'income' }),
    testCategory({ id: 'office' as CategoryId, name: 'Office', kind: 'expense' }),
  ]),
  budgetStatement(LINKED),
  budgetStatement(BY_CATEGORY),
  ...entrySeed([taxed('sale', 'sales', 23000, 3000), taxed('desk', 'office', 11500, 1500)]),
];

async function figures({ client }: ConvertApp) {
  const totals = await ledgerTotals(client);
  const shown = async (days: typeof Q1) => {
    const found = await returnFigures(client, days);
    return [found?.totalIncome ?? 0, found?.totalExpenses ?? 0, found?.netTax ?? 0];
  };
  const spent = async (of: typeof LINKED) => (await budgetTotals(client, of, APRIL)).realized;
  return {
    full: [totals.full?.income, totals.full?.expense],
    beforeTax: [totals.preTax?.income, totals.preTax?.expense],
    linkedBudget: await spent(LINKED),
    categoryBudget: await spent(BY_CATEGORY),
    returnQ1: await shown(Q1),
    returnQ2: await shown(Q2),
    paid: (await listTaxPaid(client)).get(FILING) ?? [],
    balance: await getAccountBalanceOn(client, 'biz' as AccountId, APRIL.to),
  };
}

describe('the figures (#706)', () => {
  it('drop the expense and show it as paid, and Undo brings them back', async () => {
    const row = expense({ manualBudgetId: LINKED.id });
    const app = await openConvert(row, AROUND);
    const before = {
      full: [23000, 23500],
      beforeTax: [20000, 22000],
      linkedBudget: 12000,
      categoryBudget: 12000,
      returnQ1: [0, 0, 0],
      // The return's income and expenses are with their tax.
      returnQ2: [23000, 23500, 1500],
      paid: [],
      balance: -500,
    };
    expect(await figures(app)).toEqual(before);
    const undo = await make(app, row);
    expect(await figures(app)).toEqual({
      ...before,
      full: [23000, 11500],
      beforeTax: [20000, 10000],
      linkedBudget: 0,
      categoryBudget: 0,
      returnQ2: [23000, 11500, 1500],
      paid: [{ currency: 'CAD', paid: 12000 }],
    });
    await act(() => app.undo(undo));
    expect(await figures(app)).toEqual(before);
  });
});

describe('in a currency of 0 and of 3 decimals (#706)', () => {
  it.each([
    ['JPY', 1501],
    ['KWD', 12345],
  ])('stores %s exactly, and Undo restores it', async (currency, amount) => {
    const row = expense({
      currency: currency as CurrencyCode,
      amount: amount as MinorUnits,
    });
    const app = await openConvert(row);
    const before = await app.stored();
    expect(before).toMatchObject({ currency, amount });
    const undo = await make(app, row);
    expect(withoutStamp(await app.stored())).toEqual(withoutStamp(converted(before)));
    expect((await listTaxPaid(app.database.client)).get(FILING)).toEqual([
      { currency, paid: amount },
    ]);
    await act(() => app.undo(undo));
    expect(withoutStamp(await app.stored())).toEqual(withoutStamp(before));
  });
});
