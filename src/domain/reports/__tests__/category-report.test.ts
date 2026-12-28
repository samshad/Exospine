import { describe, expect, it } from 'vitest';

import {
  benchmarkRows,
  categoryBreakdown,
  categoryCurrencies,
  categoryMonthSums,
  categoryTiles,
  filteredTotals,
  minorUnits,
  parseCategoryId,
  rankMonth,
  type CategoryMonthGroup,
  type CurrencyCode,
} from '../..';
import { category, day, EUR, standardEntry, USD } from '../../__tests__/standard-entry-fixtures';
import { must } from '../../entries/__tests__/transfer-fixtures';

const food = category('food', { sortOrder: 0 });
const veg = category('veg', { parentId: food.id });
const rent = category('rent', { sortOrder: 1 });
const power = category('power', { sortOrder: 2 });
const clothes = category('clothes', { sortOrder: 3 });
const pay = category('pay', { kind: 'income', sortOrder: 4 });
const cats = [food, veg, rent, power, clothes, pay];

const MAR = day('2026-03-01');
const APR = day('2026-04-01');

const g = (
  month: string,
  categoryId: string | null,
  amount: number,
  over: Partial<Omit<CategoryMonthGroup, 'amount' | 'month' | 'categoryId' | 'subcategoryId'>> & {
    subcategoryId?: string;
  } = {},
): CategoryMonthGroup => ({
  currency: USD,
  kind: 'standard',
  categoryKind: 'expense',
  direction: 'outflow',
  count: 1,
  ...over,
  subcategoryId:
    over.subcategoryId === undefined ? null : must(parseCategoryId(over.subcategoryId)),
  month: day(month),
  categoryId: categoryId === null ? null : must(parseCategoryId(categoryId)),
  amount: must(minorUnits(amount)),
});
const refund = (month: string, id: string, amount: number) =>
  g(month, id, amount, { direction: 'inflow' });
const sums = (groups: CategoryMonthGroup[], kind: 'expense' | 'income' = 'expense') =>
  categoryMonthSums(groups, cats, kind, USD);

describe('categoryMonthSums', () => {
  it('subtracts Refunds and splits a main total into parts from subcategoryId', () => {
    const march = sums([
      g('2026-03-01', 'food', 300, { subcategoryId: 'veg' }),
      g('2026-03-01', 'food', 100),
      refund('2026-03-01', 'food', 40),
    ]).get(MAR);
    const entry = march?.get(food);
    expect(entry?.total).toBe(360);
    expect([...(entry?.parts ?? [])].map(([c, a]) => [c.id, a])).toEqual([
      ['veg', 300],
      ['food', 60],
    ]);
  });

  it('rolls a Subcategory id in categoryId up to its main Category', () => {
    const entry = sums([g('2026-03-01', 'veg', 70)])
      .get(MAR)
      ?.get(food);
    expect(entry?.total).toBe(70);
    expect([...(entry?.parts ?? [])].map(([c]) => c.id)).toEqual(['veg']);
  });

  it('skips unknown ids, other currencies, the other side, Transfers and Corrections', () => {
    const march = sums([
      g('2026-03-01', 'ghost', 10),
      g('2026-03-01', 'rent', 20, { currency: EUR }),
      g('2026-03-01', 'pay', 30, { categoryKind: 'income', direction: 'inflow' }),
      g('2026-03-01', null, 40, { kind: 'transfer', categoryKind: null }),
      g('2026-03-01', 'rent', 50, { kind: 'balance-correction', categoryKind: null }),
      g('2026-03-01', 'rent', 5),
    ]).get(MAR);
    expect([...(march ?? [])].map(([c, s]) => [c.id, s.total])).toEqual([['rent', 5]]);
  });

  it('counts a loan payment that carries a Category', () => {
    const march = sums([g('2026-03-01', 'rent', 80, { kind: 'loan-payment' })]).get(MAR);
    expect(march?.get(rent)?.total).toBe(80);
  });

  it('keeps a too-large sum too large', () => {
    const big = g('2026-03-01', 'rent', 1);
    const march = sums([{ ...big, amount: 'too-large' }]).get(MAR);
    expect(march?.get(rent)?.total).toBe('too-large');
  });
});

describe('rankMonth', () => {
  it('equals categoryBreakdown on the same Entries', () => {
    const entries = [
      standardEntry({ categoryId: food.id, amount: must(minorUnits(300)) }),
      standardEntry({ categoryId: veg.id, amount: must(minorUnits(100)) }),
      standardEntry({ categoryId: rent.id, amount: must(minorUnits(900)) }),
      standardEntry({ categoryId: power.id, amount: must(minorUnits(50)) }),
      standardEntry({ categoryId: power.id, direction: 'inflow', amount: must(minorUnits(50)) }),
    ];
    const months = sums([
      g('2026-03-01', 'food', 300),
      g('2026-03-01', 'veg', 100),
      g('2026-03-01', 'rent', 900),
      g('2026-03-01', 'power', 50),
      refund('2026-03-01', 'power', 50),
    ]);
    expect(rankMonth(months, MAR)).toEqual(categoryBreakdown(entries, cats, 'expense'));
  });
});

describe('benchmarkRows', () => {
  const input = (groups: CategoryMonthGroup[], firstPosted = '2026-01-10') => ({
    months: sums(groups),
    categories: cats,
    kind: 'expense' as const,
    month: APR,
    lookBack: 12 as const,
    firstPosted: day(firstPosted),
  });

  it('lists this month largest first, then zero rows by average, then Category order; never-used are left out', () => {
    const rows = benchmarkRows(
      input([
        g('2026-01-01', 'food', 300),
        g('2026-02-01', 'food', 300),
        g('2026-03-01', 'food', 300),
        g('2026-01-01', 'power', 90),
        g('2026-02-01', 'power', 90),
        g('2026-03-01', 'power', 90),
        g('2026-02-01', 'rent', 90),
        g('2026-04-01', 'food', 354),
        g('2026-04-01', 'rent', 1000),
      ]),
    );
    expect(rows.map((r) => [r.category.id, r.current, r.average])).toEqual([
      ['rent', 1000, 30],
      ['food', 354, 300],
      ['power', 0, 90],
    ]);
    expect(rows[1]?.change).toEqual({ kind: 'percent', value: 18 });
    expect(rows[0]?.change).toEqual({ kind: 'percent', value: 3233 });
    expect(rows.map((r) => r.percent)).toEqual([74, 26, 0]);
  });

  it('divides only by the months since the first Entry', () => {
    const rows = benchmarkRows(
      input([
        g('2026-01-01', 'food', 300),
        g('2026-02-01', 'food', 280),
        g('2026-03-01', 'food', 320),
        g('2026-04-01', 'food', 330),
      ]),
    );
    expect(rows[0]).toMatchObject({ average: 300, change: { kind: 'percent', value: 10 } });
  });

  it("rounds a half percent of a Category's change away from zero", () => {
    const rows = benchmarkRows(
      input([
        g('2026-01-01', 'food', 200),
        g('2026-02-01', 'food', 200),
        g('2026-03-01', 'food', 200),
        g('2026-01-01', 'rent', 200),
        g('2026-02-01', 'rent', 200),
        g('2026-03-01', 'rent', 200),
        g('2026-04-01', 'food', 301),
        g('2026-04-01', 'rent', 99),
      ]),
    );
    expect(rows.map((r) => [r.category.id, r.change])).toEqual([
      ['food', { kind: 'percent', value: 51 }],
      ['rent', { kind: 'percent', value: -51 }],
    ]);
  });

  it('shows no average and `new` when the first Entry is this month', () => {
    const rows = benchmarkRows(input([g('2026-04-01', 'food', 100)], '2026-04-02'));
    expect(rows[0]).toMatchObject({ average: null, change: { kind: 'new' } });
  });

  it('puts a refund-only Category with an average above 0 among the zero rows, showing -50 (D13)', () => {
    const rows = benchmarkRows(
      input([
        g('2026-02-01', 'clothes', 120),
        g('2026-03-01', 'clothes', 120),
        refund('2026-04-01', 'clothes', 50),
        g('2026-04-01', 'rent', 10),
      ]),
    );
    expect(rows.map((r) => [r.category.id, r.current])).toEqual([
      ['rent', 10],
      ['clothes', -50],
    ]);
  });

  it('lists a refund-only Category with no average too (#747)', () => {
    const rows = benchmarkRows(input([refund('2026-04-01', 'clothes', 50)], '2026-04-02'));
    expect(rows.map((r) => [r.category.id, r.current, r.average, r.percent])).toEqual([
      ['clothes', -50, null, 0],
    ]);
  });

  it('puts Categories below zero after those above, so the rows add up to the total (#747)', () => {
    const groups = [
      g('2026-04-01', 'clothes', 50),
      refund('2026-04-01', 'clothes', 200),
      g('2026-04-01', 'food', 100),
      refund('2026-04-01', 'rent', 30),
      g('2026-04-01', 'power', 5),
      refund('2026-04-01', 'power', 5),
    ];
    const rows = benchmarkRows(input(groups, '2026-04-02'));
    expect(rows.map((r) => [r.category.id, r.current, r.percent])).toEqual([
      ['food', 100, 100],
      ['rent', -30, 0],
      ['clothes', -150, 0],
    ]);
    expect(categoryTiles(rows, sums(groups), APR).total).toBe(-80);
  });

  it('lists the income side below zero too', () => {
    const groups = [g('2026-04-01', 'pay', 70, { categoryKind: 'income' })];
    const rows = benchmarkRows({ ...input([]), months: sums(groups, 'income'), kind: 'income' });
    expect(rows.map((r) => [r.category.id, r.current])).toEqual([['pay', -70]]);
  });

  it('orders the rows not above zero by average, one without as 0, then Category order', () => {
    const rows = benchmarkRows(
      input([
        g('2026-03-01', 'power', 1200),
        refund('2026-04-01', 'clothes', 50),
        refund('2026-04-01', 'rent', 10),
      ]),
    );
    expect(rows.map((r) => r.category.id)).toEqual(['power', 'rent', 'clothes']);
  });

  it('carries the parts, the main Category own part included', () => {
    const rows = benchmarkRows(
      input([g('2026-04-01', 'food', 300, { subcategoryId: 'veg' }), g('2026-04-01', 'food', 100)]),
    );
    expect(rows[0]?.subcategories.map((s) => [s.category.id, s.amount])).toEqual([
      ['veg', 300],
      ['food', 100],
    ]);
  });
});

describe('categoryCurrencies', () => {
  it('orders currencies by Entry count, ties A to Z, counting only the side', () => {
    const cad = 'CAD' as CurrencyCode;
    const order = categoryCurrencies(
      [
        g('2026-03-01', 'rent', 1, { currency: EUR, count: 4 }),
        g('2026-03-01', 'rent', 1, { currency: USD, count: 2 }),
        g('2026-04-01', 'rent', 1, { currency: USD, count: 1 }),
        g('2026-03-01', 'rent', 1, { currency: cad, count: 3 }),
        g('2026-03-01', 'pay', 1, { currency: cad, count: 9, categoryKind: 'income' }),
      ],
      'expense',
    );
    expect(order).toEqual([EUR, cad, USD]);
  });
});

describe('categoryTiles', () => {
  it('gives the total, the biggest Category and the most above its average in money (D6)', () => {
    const months = sums([
      g('2026-01-01', 'rent', 1800),
      g('2026-02-01', 'rent', 1800),
      g('2026-03-01', 'rent', 1800),
      g('2026-01-01', 'food', 5),
      g('2026-02-01', 'food', 5),
      g('2026-03-01', 'food', 5),
      g('2026-04-01', 'rent', 2000),
      g('2026-04-01', 'food', 15),
    ]);
    const rows = benchmarkRows({
      months,
      categories: cats,
      kind: 'expense',
      month: APR,
      lookBack: 12,
      firstPosted: day('2026-01-10'),
    });
    const tiles = categoryTiles(rows, months, APR);
    expect(tiles.total).toBe(2015);
    expect(tiles.biggest?.category.id).toBe('rent');
    expect(tiles.mostAbove).toMatchObject({ above: 200, row: { category: { id: 'rent' } } });
  });

  it('never calls a Category above an average of 0 (D13: it reads new)', () => {
    const months = sums([g('2026-01-01', 'rent', 100), g('2026-04-01', 'food', 800)]);
    const rows = benchmarkRows({
      months,
      categories: cats,
      kind: 'expense',
      month: APR,
      lookBack: 12,
      firstPosted: day('2026-01-10'),
    });
    expect(rows[0]).toMatchObject({ average: 0, change: { kind: 'new' } });
    expect(categoryTiles(rows, months, APR).mostAbove).toBeNull();
  });

  it('totals every main Category, an unlisted Refund too, as the Summary does', () => {
    const groups = [g('2026-03-01', 'rent', 1000), refund('2026-03-01', 'clothes', 50)];
    const months = sums(groups);
    const rows = benchmarkRows({
      months,
      categories: cats,
      kind: 'expense',
      month: MAR,
      lookBack: 12,
      firstPosted: null,
    });
    expect(categoryTiles(rows, months, MAR).total).toBe(950);
    expect(filteredTotals(groups)[0]?.expense).toBe(950);
  });

  it('has no biggest and no most-above for no rows', () => {
    expect(categoryTiles([], new Map(), APR)).toEqual({ total: 0, biggest: null, mostAbove: null });
  });
});
