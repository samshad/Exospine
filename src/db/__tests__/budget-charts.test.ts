// @vitest-environment node
import { type BudgetId, type CategoryId, type CivilDate, type Entry, TOO_LARGE } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { budgetCategoryTotals, budgetDayTotals } from '../repositories/budget-chart-repository';
import { listCountedPage } from '../repositories/budget-totals-repository';
import { testBudget } from '../testing/budget-fixture';
import { made, openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const PERIOD = { from: '2026-12-01' as CivilDate, to: '2026-12-31' as CivilDate };
const budget = testBudget({ id: 'b1' as BudgetId });
const GROCERIES = 'cat-groceries' as CategoryId;
const amount = (n: number) => n as Entry['amount'];

describe('budgetCategoryTotals (story 97)', () => {
  it('totals each Category, Side-signed, with Refunds, Uncategorised and other periods apart', async () => {
    client = await openLedger([
      made('g1', '2026-12-02', { amount: amount(100), categoryId: GROCERIES }),
      made('g2', '2026-12-03', { amount: amount(250), categoryId: GROCERIES }),
      made('back', '2026-12-04', {
        amount: amount(50),
        categoryId: GROCERIES,
        direction: 'inflow',
      }),
      made('none', '2026-12-05', { amount: amount(70), categoryId: null }),
      made('plan', '2026-12-06', { amount: amount(900), status: 'scheduled' }),
      made('old', '2026-11-30', { amount: amount(900), categoryId: GROCERIES }),
    ]);
    const rows = await budgetCategoryTotals(client, budget, PERIOD);
    expect(rows).toEqual(
      expect.arrayContaining([
        { categoryId: GROCERIES, subcategoryId: null, entries: 3, total: 300 },
        { categoryId: null, subcategoryId: null, entries: 1, total: 70 },
      ]),
    );
    expect(rows).toHaveLength(2);
  });

  it('is empty with nothing counted', async () => {
    client = await openLedger([]);
    expect(await budgetCategoryTotals(client, budget, PERIOD)).toEqual([]);
  });

  it('reads a sum past the limit as too large', async () => {
    const big = amount(Number.MAX_SAFE_INTEGER);
    client = await openLedger([
      made('a', '2026-12-02', { amount: big, categoryId: GROCERIES }),
      made('b', '2026-12-03', { amount: big, categoryId: GROCERIES }),
    ]);
    const [row] = await budgetCategoryTotals(client, budget, PERIOD);
    expect(row?.total).toBe(TOO_LARGE);
  });
});

describe('budgetDayTotals (stories 100, 105)', () => {
  const entries = [
    made('d1', '2026-12-03', { amount: amount(100), categoryId: GROCERIES }),
    made('d2', '2026-12-03', { amount: amount(40), categoryId: null }),
    made('d3', '2026-12-01', { amount: amount(10), categoryId: GROCERIES }),
    made('out', '2027-01-01', { amount: amount(999) }),
  ];

  it('totals each day of the window, in day order', async () => {
    client = await openLedger(entries);
    expect(await budgetDayTotals(client, budget, PERIOD, null)).toEqual([
      { day: '2026-12-01', entries: 1, total: 10 },
      { day: '2026-12-03', entries: 2, total: 140 },
    ]);
  });

  it('counts only a Category slice when given one', async () => {
    client = await openLedger(entries);
    expect(
      await budgetDayTotals(client, budget, PERIOD, { category: GROCERIES, sub: 'all' }),
    ).toEqual([
      { day: '2026-12-01', entries: 1, total: 10 },
      { day: '2026-12-03', entries: 1, total: 100 },
    ]);
    expect(await budgetDayTotals(client, budget, PERIOD, { category: null, sub: 'all' })).toEqual([
      { day: '2026-12-03', entries: 1, total: 40 },
    ]);
  });

  it('reads one window across several periods', async () => {
    client = await openLedger(entries);
    const wide = { from: '2026-12-01' as CivilDate, to: '2027-01-31' as CivilDate };
    const days = await budgetDayTotals(client, budget, wide, null);
    expect(days.map((d) => d.day)).toEqual(['2026-12-01', '2026-12-03', '2027-01-01']);
  });
});

describe('a loan payment with interest (stories 72, 73)', () => {
  const on = testBudget({ id: 'b1' as BudgetId, countLoanEntries: true });
  const bank = 'cat-bank' as CategoryId;
  const payment = made('pay', '2026-12-05', {
    kind: 'loan-payment',
    loanId: 'loan-1',
    categoryId: bank,
    amount: amount(88000),
    loanInterestAmount: amount(4667),
  });

  it('counts $46.67 under the interest Category and $833.33 as Uncategorised', async () => {
    client = await openLedger([payment]);
    expect(await budgetCategoryTotals(client, on, PERIOD)).toEqual([
      { categoryId: null, subcategoryId: null, entries: 1, total: 83333 },
      { categoryId: bank, subcategoryId: null, entries: 1, total: 4667 },
    ]);
    for (const category of [null, bank]) {
      const page = await listCountedPage(client, on, PERIOD, null, { category, sub: 'all' });
      expect(page.entries.map((e) => [e.id, e.amount])).toEqual([['pay', 88000]]);
    }
  });

  it('counts one Entry on its day', async () => {
    client = await openLedger([payment]);
    expect(await budgetDayTotals(client, on, PERIOD, null)).toEqual([
      { day: '2026-12-05', entries: 1, total: 88000 },
    ]);
  });
});

describe('listCountedPage with a slice (story 99)', () => {
  it('lists only the Entries of that Category', async () => {
    client = await openLedger([
      made('g', '2026-12-02', { categoryId: GROCERIES }),
      made('n', '2026-12-03', { categoryId: null }),
    ]);
    const sliced = await listCountedPage(client, budget, PERIOD, null, {
      category: GROCERIES,
      sub: 'all',
    });
    expect(sliced.entries.map((e) => e.id)).toEqual(['g']);
    const all = await listCountedPage(client, budget, PERIOD, null);
    expect(all.entries).toHaveLength(2);
  });
});
