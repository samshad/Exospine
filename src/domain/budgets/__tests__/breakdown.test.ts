import { describe, expect, it } from 'vitest';
import {
  breakdownRows,
  TOO_LARGE,
  type BreakdownInput,
  type CategoryTotal,
  type TotalAmount,
} from '../..';
import { budget, catId } from './budget-fixtures';
import { cat, fixedLimit, shareLimit, sub } from './limit-fixtures';

const food = cat('food', { sortOrder: 1, colour: 7 });
const rent = cat('rent', { sortOrder: 0 });
const fun = cat('fun', { sortOrder: 2 });
const veg = sub('veg', 'food');
const meat = sub('meat', 'food', { sortOrder: 1 });
const categories = [food, rent, fun, veg, meat];

const total = (
  category: string | null,
  amount: TotalAmount,
  entries = 1,
  subcategory: string | null = null,
): CategoryTotal => ({
  categoryId: category === null ? null : catId(category),
  subcategoryId: subcategory === null ? null : catId(subcategory),
  entries,
  total: amount,
});

const run = (over: Partial<BreakdownInput> = {}) =>
  breakdownRows({
    budget: budget(),
    categories,
    limits: [],
    totals: [],
    showSubcategories: false,
    showEmpty: false,
    ...over,
  });
const pick = (r: ReturnType<typeof run>) => r.rows.map((x) => [x.name, x.amount, x.percent]);

describe('breakdownRows', () => {
  it('sums own plus Subcategory totals into the main row, largest first, percents sum to 100', () => {
    const r = run({
      totals: [
        total('food', 100, 1, 'veg'),
        total('food', 50),
        total('rent', 300),
        total('fun', 50),
      ],
    });
    expect(pick(r)).toEqual([
      ['rent', 300, 60],
      ['food', 150, 30],
      ['fun', 50, 10],
    ]);
    expect(r.rows.map((x) => x.entries)).toEqual([1, 2, 1]);
    expect(r.total).toBe(500);
    expect(r.rows[1]?.colour).toBe(7);
    expect(r.rows[1]?.slice).toEqual({ category: catId('food'), sub: 'all' });
  });

  it('puts Uncategorised in the percent set, after the counted rows', () => {
    const r = run({ totals: [total(null, 100), total('rent', 100), total('fun', 100)] });
    expect(r.rows.map((x) => x.name)).toEqual(['rent', 'fun', 'Uncategorised']);
    expect(r.rows.map((x) => x.percent)).toEqual([34, 33, 33]);
    expect(r.rows[2]?.slice).toEqual({ category: null, sub: 'all' });
    expect(r.rows[2]?.limit).toBeNull();
  });

  it('lists a refunded Category at 0% and leaves it out of the shares', () => {
    const r = run({ totals: [total('rent', 200), total('fun', -30), total(null, -5)] });
    expect(pick(r)).toEqual([
      ['rent', 200, 100],
      ['fun', -30, 0],
      ['Uncategorised', -5, 0],
    ]);
    expect(r.total).toBe(165);
  });

  it('shows Subcategory rows under their main row with a share of the same total', () => {
    const r = run({
      showSubcategories: true,
      totals: [total('food', 20, 1, 'veg'), total('food', 80, 1, 'meat'), total('rent', 100)],
    });
    expect(r.rows.map((x) => [x.name, x.depth, x.percent])).toEqual([
      ['rent', 0, 50],
      ['food', 0, 50],
      ['meat', 1, 40],
      ['veg', 1, 10],
    ]);
    expect(r.rows[2]?.slice).toEqual({ category: catId('food'), sub: catId('meat') });
    expect(run({ totals: [total('food', 20, 1, 'veg')] }).rows).toHaveLength(1);
  });

  it('takes the limit through limitBase: the Budget amount, or the limited parent', () => {
    const r = run({
      showSubcategories: true,
      limits: [fixedLimit('food', 20000), shareLimit('veg', 5000), shareLimit('rent', 1000)],
      totals: [total('food', 100, 1, 'veg'), total('rent', 50)],
    });
    const limit = (name: string) => r.rows.find((x) => x.name === name)?.limit;
    expect(limit('food')).toBe(20000);
    expect(limit('veg')).toBe(10000);
    expect(limit('rent')).toBe(5000);
    expect(limit('meat')).toBeUndefined();
  });

  it('hides empty rows until asked, and counts them either way', () => {
    const limits = [fixedLimit('fun', 1000), fixedLimit('rent', 5000)];
    const totals = [total('rent', 10)];
    const hidden = run({ limits, totals });
    expect(hidden.rows.map((x) => x.name)).toEqual(['rent']);
    expect(hidden.emptyCount).toBe(1);
    const shown = run({ limits, totals, showEmpty: true });
    expect(shown.rows.map((x) => [x.name, x.entries, x.amount, x.percent, x.limit])).toEqual([
      ['rent', 1, 10, 100, 5000],
      ['fun', 0, 0, 0, 1000],
    ]);
  });

  it('puts empty rows last, after Uncategorised, and skips Categories out of scope', () => {
    const b = budget({ kind: 'automatic', includedCategoryIds: [catId('rent'), catId('food')] });
    const r = run({
      budget: b,
      showEmpty: true,
      limits: [fixedLimit('fun', 1000), fixedLimit('food', 2000)],
      totals: [total(null, 5), total('rent', 10)],
    });
    expect(r.rows.map((x) => x.name)).toEqual(['rent', 'Uncategorised', 'food']);
    expect(r.emptyCount).toBe(1);
  });

  it('lists empty Subcategory rows only with Subcategories shown', () => {
    const limits = [fixedLimit('veg', 100)];
    const totals = [total('food', 10, 1, 'meat')];
    const grouped = run({ limits, totals, showEmpty: true });
    expect(grouped.rows.map((x) => x.name)).toEqual(['food']);
    expect(grouped.emptyCount).toBe(0);
    const r = run({ limits, totals, showEmpty: true, showSubcategories: true });
    expect(r.rows.map((x) => [x.name, x.depth])).toEqual([
      ['food', 0],
      ['meat', 1],
      ['veg', 1],
    ]);
    expect(r.emptyCount).toBe(1);
  });

  it('shows an empty Subcategory with a limit under a header main row that has no Entries or limit', () => {
    const limits = [fixedLimit('veg', 100)];
    const r = run({ limits, showEmpty: true, showSubcategories: true });
    expect(r.rows.map((x) => [x.name, x.depth, x.entries])).toEqual([
      ['food', 0, 0],
      ['veg', 1, 0],
    ]);
    expect(r.emptyCount).toBe(1);
    const grouped = run({ limits, showEmpty: true });
    expect(grouped.rows).toEqual([]);
    expect(grouped.emptyCount).toBe(0);
    expect(run({ limits, showSubcategories: true }).rows).toEqual([]);
  });

  it('breaks amount ties by sort order', () => {
    const r = run({ totals: [total('food', 10), total('rent', 10), total('fun', 10)] });
    expect(r.rows.map((x) => x.name)).toEqual(['rent', 'food', 'fun']);
  });

  it('stays exact past the safe integer range and reads too large', () => {
    const max = Number.MAX_SAFE_INTEGER;
    const r = run({ totals: [total('rent', max), total('fun', max)] });
    expect(r.total).toBe(TOO_LARGE);
    expect(r.rows.map((x) => [x.amount, x.percent])).toEqual([
      [max, 50],
      [max, 50],
    ]);
    const big = run({ totals: [total('food', max, 1, 'veg'), total('food', max)] });
    expect(big.rows[0]?.amount).toBe(TOO_LARGE);
  });

  it('gives nothing for no totals', () => {
    expect(run()).toEqual({ rows: [], total: 0, emptyCount: 0 });
  });
});
