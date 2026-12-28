import { describe, expect, it } from 'vitest';
import {
  balanceMovement,
  countsToward,
  incomeExpenseTotals,
  type CountableEntry,
  type CountingPolicy,
} from '../..';
import { entry, EUR, USD } from '../../__tests__/entry-fixtures';

describe('incomeExpenseTotals', () => {
  const realized = (es: CountableEntry[]) => incomeExpenseTotals(es, 'realized').get(USD);

  it('sums Income and Expense on their own Sides', () => {
    const t = realized([
      entry({ amount: 5000, direction: 'inflow', categoryKind: 'income', tax: 500 }),
      entry({ amount: 1200, tax: 100 }),
      entry({ amount: 300 }),
    ]);
    expect(t).toEqual({ income: 5000, expense: 1500, net: 3500, incomeTax: 500, expenseTax: 100 });
  });

  it('nets Refunds on their own Side and lets a total go below zero', () => {
    const t = realized([
      entry({ amount: 1000, direction: 'inflow', tax: 100 }),
      entry({ amount: 200, direction: 'outflow', categoryKind: 'income' }),
    ]);
    expect(t).toEqual({ income: -200, expense: -1000, net: 800, incomeTax: 0, expenseTax: -100 });
  });

  it('brings spend and tax back to zero when a taxed purchase is fully refunded', () => {
    const t = realized([
      entry({ amount: 11500, tax: 1500 }),
      entry({ amount: 11500, direction: 'inflow', tax: 1500 }),
    ]);
    expect(t).toEqual({ income: 0, expense: 0, net: 0, incomeTax: 0, expenseTax: 0 });
  });

  it('never counts Transfers or Balance Corrections, under any policy', () => {
    const es = [
      entry({ kind: 'transfer', categoryKind: null }),
      entry({ kind: 'transfer', categoryKind: 'expense', direction: 'inflow' }),
      entry({ kind: 'balance-correction', categoryKind: null, direction: 'inflow' }),
    ];
    for (const p of ['realized', 'scheduled', 'balance'] as CountingPolicy[]) {
      expect(incomeExpenseTotals(es, p).size).toBe(0);
    }
  });

  it('counts a loan payment or forgiveness under its Category Side; Principal and uncategorised loan rows stay out', () => {
    const t = realized([
      entry({ kind: 'loan-payment', amount: 400, categoryKind: 'expense' }),
      entry({ kind: 'loan-payment', amount: 900, direction: 'inflow', categoryKind: 'income' }),
      entry({ kind: 'loan-forgiveness', amount: 50, categoryKind: 'expense' }),
      entry({ kind: 'loan-principal', amount: 7000, categoryKind: 'expense' }),
      entry({ kind: 'loan-payment', amount: 123, categoryKind: null }),
      entry({ kind: 'loan-forgiveness', amount: 456, categoryKind: null }),
      entry({ kind: 'loan-principal', amount: 789, categoryKind: null }),
    ]);
    expect(t).toEqual({ income: 900, expense: 450, net: 450, incomeTax: 0, expenseTax: 0 });
  });

  it('counts only the interest of a loan payment on either Side, and moves the balance by all of it', () => {
    const borrowed = entry({
      kind: 'loan-payment',
      amount: 88000,
      loanInterestAmount: 4667,
      categoryKind: 'expense',
    });
    const lent = entry({ ...borrowed, amount: 88000, loanInterestAmount: 4667, tax: null });
    expect(realized([borrowed])).toMatchObject({ income: 0, expense: 4667, net: -4667 });
    expect(
      realized([{ ...lent, direction: 'inflow', categoryKind: 'income' as const }]),
    ).toMatchObject({ income: 4667, expense: 0, net: 4667 });
    expect(balanceMovement([borrowed]).get(USD)).toBe(-88000);
  });

  it('applies the Counting Policies to status', () => {
    const es = [
      entry({ amount: 100 }),
      entry({ amount: 10, status: 'scheduled' }),
      entry({ amount: 1, status: 'skipped' }),
    ];
    expect(incomeExpenseTotals(es, 'realized').get(USD)?.expense).toBe(100);
    expect(incomeExpenseTotals(es, 'scheduled').get(USD)?.expense).toBe(110);
    expect(incomeExpenseTotals(es, 'balance').get(USD)?.expense).toBe(100);
  });

  it('keeps one total per currency', () => {
    const totals = incomeExpenseTotals(
      [entry({ amount: 100 }), entry({ amount: 7, currency: EUR }), entry({ amount: 5 })],
      'realized',
    );
    expect(totals.size).toBe(2);
    expect(totals.get(USD)?.expense).toBe(105);
    expect(totals.get(EUR)?.expense).toBe(7);
  });
});

describe('countsToward', () => {
  it('follows status and policy', () => {
    const posted = entry({});
    const scheduled = entry({ status: 'scheduled' });
    const skipped = entry({ status: 'skipped' });
    expect(countsToward(posted, 'realized')).toBe(true);
    expect(countsToward(scheduled, 'realized')).toBe(false);
    expect(countsToward(scheduled, 'scheduled')).toBe(true);
    expect(countsToward(scheduled, 'balance')).toBe(false);
    for (const p of ['realized', 'scheduled', 'balance'] as CountingPolicy[]) {
      expect(countsToward(skipped, p)).toBe(false);
    }
  });
});

describe('balanceMovement', () => {
  it('covers Posted Entries of every kind, per currency', () => {
    const moved = balanceMovement([
      entry({ amount: 1000, direction: 'inflow', categoryKind: 'income' }),
      entry({ amount: 300, kind: 'transfer', categoryKind: null }),
      entry({ amount: 50, kind: 'balance-correction', categoryKind: null, direction: 'inflow' }),
      entry({ amount: 40, status: 'scheduled' }),
      entry({ amount: 30, status: 'skipped' }),
      entry({ amount: 9, currency: EUR }),
    ]);
    expect(moved.get(USD)).toBe(750);
    expect(moved.get(EUR)).toBe(-9);
  });
});

describe('totals stay exact at the edge of the safe range', () => {
  const MAX = Number.MAX_SAFE_INTEGER;

  it('gives too large beyond 2^53 - 1 instead of rounding it', () => {
    const three = [entry({ amount: MAX }), entry({ amount: MAX }), entry({ amount: MAX })];
    const totals = incomeExpenseTotals(three, 'realized').get(USD);
    expect(totals?.expense).toBe('too-large');
    expect(totals?.net).toBe('too-large');
    expect(balanceMovement(three).get(USD)).toBe('too-large');
  });

  it('keeps exact results when large amounts cancel out', () => {
    const cancelling = [
      entry({ amount: MAX, direction: 'inflow', categoryKind: 'income' }),
      entry({ amount: MAX, direction: 'inflow', categoryKind: 'income' }),
      entry({ amount: MAX, direction: 'outflow', categoryKind: 'income' }),
      entry({ amount: 5, direction: 'outflow', categoryKind: 'income' }),
    ];
    expect(incomeExpenseTotals(cancelling, 'realized').get(USD)?.income).toBe(MAX - 5);
    const moves = [
      entry({ amount: MAX, direction: 'inflow' }),
      entry({ amount: MAX, direction: 'inflow' }),
      entry({ amount: MAX, direction: 'outflow' }),
      entry({ amount: 5, direction: 'outflow' }),
    ];
    expect(balanceMovement(moves).get(USD)).toBe(MAX - 5);
  });
});
