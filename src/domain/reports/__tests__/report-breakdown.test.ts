import { describe, expect, it } from 'vitest';

import {
  breakdownBlocks,
  compareMoneyMoved,
  effectiveBreakdown,
  HOME_BOOK_ID,
  minorUnits,
  parseAccountId,
  parseBookId,
  parseCategoryId,
  type BreakdownKeys,
  type BreakdownRowKey,
  type BreakdownTotalsGroup,
  type TaxRate,
} from '../..';
import { category, day, EUR, USD } from '../../__tests__/standard-entry-fixtures';
import { must } from '../../entries/__tests__/transfer-fixtures';

const m = (n: number) => must(minorUnits(n));
const cat = (id: string) => must(parseCategoryId(id));
const acct = (id: string) => must(parseAccountId(id));
const shop = must(parseBookId('shop'));
const shop2 = must(parseBookId('shop2'));
const rate = (n: number) => n as TaxRate;

const categories = [
  category('food'),
  category('coffee', { parentId: cat('food') }),
  category('rent'),
  category('pay', { kind: 'income' }),
];

function g(
  over: Partial<Omit<BreakdownTotalsGroup, 'amount'>> & { amount: number },
): BreakdownTotalsGroup {
  const { amount, ...rest } = over;
  return {
    currency: USD,
    kind: 'standard',
    categoryKind: 'expense',
    direction: 'outflow',
    month: day('2026-03-01'),
    categoryId: cat('food'),
    subcategoryId: null,
    accountId: acct('visa'),
    bookId: HOME_BOOK_ID,
    taxLabel: null,
    taxRate: null,
    hasTax: false,
    ...rest,
    amount: m(amount),
  };
}
const income = { categoryKind: 'income' as const, direction: 'inflow' as const };

const keys = (
  groupBy: BreakdownKeys['groupBy'],
  thenBy: BreakdownKeys['thenBy'] = 'none',
  deleted: (k: BreakdownRowKey) => boolean = () => false,
): BreakdownKeys => ({ groupBy, thenBy, label: (k) => JSON.stringify(k), deleted });

const ids = (rows: readonly { key: BreakdownRowKey }[]) =>
  rows.map((r) => ('id' in r.key ? r.key.id : 'from' in r.key ? r.key.from : r.key.kind));

describe('breakdownBlocks', () => {
  it('groups by main category, mapping a Subcategory id to its main', () => {
    const [block] = breakdownBlocks(
      [
        g({ amount: 100 }),
        g({ amount: 50, categoryId: cat('coffee') }),
        g({ amount: 70, categoryId: cat('rent') }),
      ],
      keys('main-category'),
      categories,
    );
    expect(ids(block?.rows ?? [])).toEqual(['food', 'rent']);
    expect(block?.rows[0]?.totals.expense).toBe(150);
  });

  it('adds rows up to the block total and lets a Refund lower its row', () => {
    const [block] = breakdownBlocks(
      [
        g({ amount: 400 }),
        g({ amount: 100, direction: 'inflow' }),
        g({ ...income, amount: 900, categoryId: cat('pay') }),
      ],
      keys('main-category'),
      categories,
    );
    expect(block?.rows.map((r) => r.totals.expense)).toEqual([0, 300]);
    expect(block?.total).toMatchObject({ income: 900, expense: 300, net: 600 });
    expect(block?.rows.reduce((s, r) => s + Number(r.totals.income), 0)).toBe(900);
  });

  it('shows each Business Book by its own id', () => {
    const [block] = breakdownBlocks(
      [g({ amount: 10, bookId: shop }), g({ amount: 20, bookId: shop2 }), g({ amount: 5 })],
      keys('book'),
      categories,
    );
    expect(ids(block?.rows ?? [])).toEqual([shop2, shop, HOME_BOOK_ID]);
  });

  it('puts a Subcategory under its main and folds every null Subcategory into one row under Group by', () => {
    const groups = [
      g({ amount: 30, subcategoryId: cat('coffee') }),
      g({ amount: 20 }),
      g({ amount: 10, categoryId: cat('rent') }),
    ];
    const [top] = breakdownBlocks(groups, keys('subcategory'), categories);
    expect(top?.rows.map((r) => r.key)).toEqual([
      { kind: 'subcategory', mainId: cat('food'), id: cat('coffee') },
      { kind: 'subcategory', mainId: null, id: null },
    ]);
    expect(top?.rows[1]?.totals.expense).toBe(30);
  });

  it('folds null Subcategories into one Then by row per group, per main only under Main category', () => {
    const groups = [
      g({ amount: 30, subcategoryId: cat('coffee') }),
      g({ amount: 20 }),
      g({ amount: 10, categoryId: cat('rent') }),
    ];
    const [byAccount] = breakdownBlocks(groups, keys('account', 'subcategory'), categories);
    expect(byAccount?.rows[0]?.children.map((r) => r.key)).toEqual([
      { kind: 'subcategory', mainId: cat('food'), id: cat('coffee') },
      { kind: 'subcategory', mainId: null, id: null },
    ]);
    expect(byAccount?.rows[0]?.children[1]?.totals.expense).toBe(30);
    const [byMain] = breakdownBlocks(groups, keys('main-category', 'subcategory'), categories);
    expect(byMain?.rows.map((r) => r.children.map((c) => c.key))).toEqual([
      [
        { kind: 'subcategory', mainId: cat('food'), id: cat('coffee') },
        { kind: 'subcategory', mainId: cat('food'), id: null },
      ],
      [{ kind: 'subcategory', mainId: cat('rent'), id: null }],
    ]);
  });

  it('groups tax by stored label and rate, a hand-entered tax, and none', () => {
    const [block] = breakdownBlocks(
      [
        g({ amount: 100, hasTax: true, taxLabel: 'Sales tax', taxRate: rate(13_000), tax: m(13) }),
        g({ amount: 100, hasTax: true, taxLabel: 'Sales tax', taxRate: rate(13_000), tax: m(13) }),
        g({ amount: 100, hasTax: true, tax: m(5) }),
        g({ amount: 50 }),
      ],
      keys('tax-rate'),
      categories,
    );
    expect(block?.rows.map((r) => r.key)).toEqual([
      { kind: 'tax', label: 'Sales tax', rate: 13_000, hasTax: true },
      { kind: 'tax', label: null, rate: null, hasTax: true },
      { kind: 'tax', label: null, rate: null, hasTax: false },
    ]);
    expect(block?.rows[0]?.totals).toMatchObject({ expense: 200, taxPaid: 26 });
  });

  it('counts an empty and a missing tax label as one row, apart from a named one', () => {
    const taxed = { hasTax: true, taxRate: rate(13_000), tax: m(13) };
    const [block] = breakdownBlocks(
      [
        g({ ...taxed, amount: 100, taxLabel: '' }),
        g({ ...taxed, amount: 200, taxLabel: null }),
        g({ ...taxed, amount: 50, taxLabel: 'HST' }),
      ],
      keys('tax-rate'),
      categories,
    );
    expect(block?.rows.map((r) => [r.key, r.totals.expense, r.totals.taxPaid])).toEqual([
      [{ kind: 'tax', label: null, rate: 13_000, hasTax: true }, 300, 26],
      [{ kind: 'tax', label: 'HST', rate: 13_000, hasTax: true }, 50, 13],
    ]);
  });

  it('folds months into Month, Quarter and Year, oldest first, across a year', () => {
    const groups = [
      g({ amount: 1, month: day('2026-02-01') }),
      g({ amount: 900, month: day('2026-01-01') }),
      g({ amount: 5, month: day('2025-12-01') }),
      g({ amount: 5, month: day('2026-04-01') }),
    ];
    const rows = (by: BreakdownKeys['groupBy']) =>
      ids(breakdownBlocks(groups, keys(by), categories)[0]?.rows ?? []);
    expect(rows('month')).toEqual(['2025-12-01', '2026-01-01', '2026-02-01', '2026-04-01']);
    expect(rows('quarter')).toEqual(['2025-10-01', '2026-01-01', '2026-04-01']);
    expect(rows('year')).toEqual(['2025-01-01', '2026-01-01']);
  });

  it('orders by money moved, ties A to Z, with none and deleted rows last, too large first', () => {
    const [block] = breakdownBlocks(
      [
        g({ amount: 10, accountId: acct('b') }),
        g({ amount: 10, accountId: acct('a') }),
        g({ amount: 90, accountId: acct('gone') }),
        g({ amount: 500, accountId: null }),
        g({ amount: 20, accountId: acct('c') }),
      ],
      {
        ...keys('account'),
        label: (k) => ('id' in k ? String(k.id) : ''),
        deleted: (k) => k.kind === 'account' && k.id === acct('gone'),
      },
      categories,
    );
    expect(ids(block?.rows ?? [])).toEqual(['c', 'a', 'b', null, 'gone']);
    const [huge] = breakdownBlocks(
      [
        g({ amount: 10, accountId: acct('a') }),
        g({ amount: Number.MAX_SAFE_INTEGER, accountId: acct('z') }),
        g({ amount: Number.MAX_SAFE_INTEGER, accountId: acct('z') }),
      ],
      keys('account'),
      categories,
    );
    expect(ids(huge?.rows ?? [])).toEqual(['z', 'a']);
  });

  it('sorts a null Main category row last, however much money it moved (one D39 rule)', () => {
    const [block] = breakdownBlocks(
      [
        g({ amount: 10 }),
        g({ amount: 900, categoryId: null }),
        g({ amount: 20, categoryId: cat('rent') }),
      ],
      keys('main-category'),
      categories,
    );
    expect(ids(block?.rows ?? [])).toEqual(['rent', 'food', null]);
  });

  it('keeps Then by rows inside each group in the same order', () => {
    const [block] = breakdownBlocks(
      [
        g({ amount: 10, accountId: acct('a') }),
        g({ amount: 40, accountId: acct('b') }),
        g({ amount: 30, categoryId: cat('rent'), accountId: acct('a') }),
      ],
      keys('main-category', 'account'),
      categories,
    );
    expect(ids(block?.rows ?? [])).toEqual(['food', 'rent']);
    expect(ids(block?.rows[0]?.children ?? [])).toEqual(['b', 'a']);
    expect(block?.rows[0]?.children[0]?.children).toEqual([]);
  });

  it('gives one block per currency, A to Z, never mixed', () => {
    const blocks = breakdownBlocks(
      [g({ amount: 5, currency: USD }), g({ amount: 7, currency: EUR })],
      keys('main-category'),
      categories,
    );
    expect(blocks.map((b) => b.currency)).toEqual([EUR, USD]);
    expect(blocks.map((b) => b.total.expense)).toEqual([7, 5]);
  });
});

describe('effectiveBreakdown', () => {
  it('reads Tax rate as Main category while Tax is off, leaving the stored values', () => {
    const view = { groupBy: 'tax-rate', thenBy: 'tax-rate' } as const;
    expect(effectiveBreakdown(view, false)).toEqual({ groupBy: 'main-category', thenBy: 'none' });
    expect(effectiveBreakdown({ groupBy: 'account', thenBy: 'tax-rate' }, false)).toEqual({
      groupBy: 'account',
      thenBy: 'main-category',
    });
    expect(effectiveBreakdown(view, true)).toEqual({ groupBy: 'tax-rate', thenBy: 'none' });
    expect(view).toEqual({ groupBy: 'tax-rate', thenBy: 'tax-rate' });
  });

  it('reads a Then by equal to the Group by as None', () => {
    expect(effectiveBreakdown({ groupBy: 'book', thenBy: 'book' }, true).thenBy).toBe('none');
    expect(effectiveBreakdown({ groupBy: 'book', thenBy: 'month' }, true).thenBy).toBe('month');
  });
});

describe('compareMoneyMoved', () => {
  const row = (label: string, moved: number, last = false) => ({ label, moved, last });
  const order = (...rows: ReturnType<typeof row>[]) =>
    rows.sort(compareMoneyMoved).map((r) => r.label);

  it('puts last rows last, whatever money they moved', () => {
    expect(order(row('No category', 900, true), row('Rent', 1))).toEqual(['Rent', 'No category']);
  });

  it('puts the most money moved first', () => {
    expect(order(row('Apps', 1), row('Rent', 900))).toEqual(['Rent', 'Apps']);
  });

  it('breaks ties A to Z, also between two rows too large to total', () => {
    const tooLarge = Number.POSITIVE_INFINITY;
    expect(order(row('Rent', 5), row('Food', 5))).toEqual(['Food', 'Rent']);
    expect(order(row('Rent', tooLarge), row('Apps', 9), row('Food', tooLarge))).toEqual([
      'Food',
      'Rent',
      'Apps',
    ]);
  });
});
