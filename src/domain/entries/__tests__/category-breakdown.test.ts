import { describe, expect, it } from 'vitest';
import { categoryBreakdown, filteredTotals, minorUnits, sumTotals } from '../..';
import { category, standardEntry } from '../../__tests__/standard-entry-fixtures';

const m = (n: number) => {
  const r = minorUnits(n);
  if (!r.ok) throw new Error('amount');
  return r.value;
};
const food = category('food', { sortOrder: 0 });
const rent = category('rent', { sortOrder: 1 });
const veg = category('veg', { parentId: food.id });
const pay = category('pay', { kind: 'income' });
const cats = [food, rent, veg, pay];
const spend = (c: typeof food, amount: number) =>
  standardEntry({ categoryId: c.id, amount: m(amount) });

describe('categoryBreakdown', () => {
  it('lists main Categories largest first and rolls Subcategories up', () => {
    const rows = categoryBreakdown(
      [spend(food, 100), spend(rent, 500), spend(veg, 100)],
      cats,
      'expense',
    );
    expect(rows.map((r) => [r.category.id, r.amount])).toEqual([
      ['rent', 500],
      ['food', 200],
    ]);
  });
  it('gives whole-number shares that sum to 100', () => {
    const three = [category('a'), category('b', { sortOrder: 1 }), category('c', { sortOrder: 2 })];
    const rows = categoryBreakdown(
      three.map((c) => spend(c, 100)),
      three,
      'expense',
    );
    expect(rows.map((r) => r.percent)).toEqual([34, 33, 33]);
    const uneven = categoryBreakdown(
      [spend(food, 1), spend(rent, 2), spend(veg, 4)],
      cats,
      'expense',
    );
    expect(uneven.reduce((s, r) => s + r.percent, 0)).toBe(100);
  });
  it('shows only the chosen side', () => {
    const income = standardEntry({ categoryId: pay.id, direction: 'inflow', amount: m(900) });
    expect(categoryBreakdown([spend(food, 100), income], cats, 'income')).toMatchObject([
      { amount: 900, percent: 100 },
    ]);
  });
  it('never counts corrections, Transfers or unposted Entries, and nets Refunds', () => {
    const rows = categoryBreakdown(
      [
        spend(food, 1000),
        standardEntry({ categoryId: food.id, direction: 'inflow', amount: m(400) }),
        standardEntry({ kind: 'balance-correction', categoryId: null, amount: m(9000) }),
        standardEntry({ kind: 'transfer', categoryId: null, amount: m(9000) }),
        standardEntry({ categoryId: rent.id, status: 'scheduled', amount: m(9000) }),
      ],
      cats,
      'expense',
    );
    expect(rows.map((r) => [r.category.id, r.amount, r.percent])).toEqual([['food', 600, 100]]);
  });
  it('is empty when nothing counts', () => {
    expect(categoryBreakdown([], cats, 'expense')).toEqual([]);
  });
  it('keeps the percent and marks a too-large row', () => {
    const big = Number.MAX_SAFE_INTEGER;
    const rows = categoryBreakdown(
      [spend(food, big), spend(food, big), spend(rent, 1)],
      cats,
      'expense',
    );
    expect(rows.map((r) => [r.category.id, r.amount, r.percent])).toEqual([
      ['food', 'too-large', 100],
      ['rent', 1, 0],
    ]);
  });
});

describe('categoryBreakdown with Categories whose Refunds are larger (#747)', () => {
  const clothing = category('clothing', { sortOrder: 2 });
  const books = category('books', { sortOrder: 3 });
  const all = [...cats, clothing, books];
  const back = (c: typeof food, amount: number) =>
    standardEntry({ categoryId: c.id, direction: 'inflow', amount: m(amount) });
  const shown = (entries: ReturnType<typeof back>[], side: 'expense' | 'income' = 'expense') =>
    categoryBreakdown(entries, all, side).map((r) => [r.category.id, r.amount, r.percent]);

  it('lists one below zero with 0%, so the rows add up to the Expense total', () => {
    const entries = [spend(clothing, 5000), back(clothing, 20000), spend(food, 10000)];
    expect(shown(entries)).toEqual([
      ['food', 10000, 100],
      ['clothing', -15000, 0],
    ]);
    const totals = filteredTotals(
      entries.map((e) => ({
        currency: e.currency,
        kind: e.kind,
        categoryKind: 'expense' as const,
        direction: e.direction,
        amount: e.amount,
      })),
    );
    expect(totals[0]?.expense).toBe(-5000);
    const sum = categoryBreakdown(entries, all, 'expense').map((r) => r.amount);
    expect(sumTotals(sum)).toBe(totals[0]?.expense);
  });
  it('is not empty with only refunds: largest refund first, then Category order', () => {
    expect(shown([back(books, 100), back(clothing, 100), back(rent, 300)])).toEqual([
      ['rent', -300, 0],
      ['clothing', -100, 0],
      ['books', -100, 0],
    ]);
  });
  it('leaves a sum of exactly 0 out', () => {
    expect(shown([spend(clothing, 500), back(clothing, 500)])).toEqual([]);
  });
  it('does the same on the income side', () => {
    const paid = standardEntry({ categoryId: pay.id, direction: 'outflow', amount: m(700) });
    expect(shown([paid], 'income')).toEqual([['pay', -700, 0]]);
  });
});

describe('categoryBreakdown with loan rows', () => {
  const loan = (kind: 'loan-payment' | 'loan-forgiveness' | 'loan-principal', c: typeof food) => ({
    ...spend(c, 300),
    kind,
  });
  it('counts a loan payment or forgiveness under its Category; Principal never counts', () => {
    const rows = categoryBreakdown(
      [
        loan('loan-payment', food),
        loan('loan-forgiveness', food),
        loan('loan-principal', rent),
        spend(food, 100),
      ],
      cats,
      'expense',
    );
    expect(rows.map((r) => [r.category.id, r.amount])).toEqual([['food', 700]]);
  });
  it('counts only the interest of a payment under its interest Category', () => {
    const payment = {
      ...spend(food, 88000),
      kind: 'loan-payment' as const,
      loanInterestAmount: m(4667),
    };
    const rows = categoryBreakdown([payment], cats, 'expense');
    expect(rows.map((r) => [r.category.id, r.amount])).toEqual([['food', 4667]]);
  });
  it('leaves loan rows without a Category out', () => {
    const none = { ...loan('loan-payment', food), categoryId: null };
    const gone = { ...loan('loan-forgiveness', food), categoryId: null };
    expect(categoryBreakdown([none, gone], cats, 'expense')).toEqual([]);
  });
});
