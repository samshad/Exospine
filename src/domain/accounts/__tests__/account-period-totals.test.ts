import { describe, expect, it } from 'vitest';
import { accountPeriodTotals, minorUnits } from '../..';
import { category, standardEntry } from '../../__tests__/standard-entry-fixtures';

const m = (n: number) => {
  const r = minorUnits(n);
  if (!r.ok) throw new Error('amount');
  return r.value;
};
const cats = [category('food'), category('pay', { kind: 'income' })];
const correction = (
  direction: 'inflow' | 'outflow',
  amount: number,
  status: 'posted' | 'scheduled' = 'posted',
) =>
  standardEntry({
    kind: 'balance-correction',
    categoryId: null,
    direction,
    amount: m(amount),
    status,
  });

describe('accountPeriodTotals', () => {
  it('sums Income, Expense and Net', () => {
    const t = accountPeriodTotals(
      [
        standardEntry({ amount: m(1000) }),
        standardEntry({ categoryId: cats[1]?.id ?? null, direction: 'inflow', amount: m(5000) }),
      ],
      cats,
    );
    expect(t).toMatchObject({ income: 5000, expense: 1000, net: 4000 });
  });
  it('keeps corrections out of Income, Expense and Net and apart in and out', () => {
    const t = accountPeriodTotals(
      [
        correction('inflow', 700),
        correction('outflow', 200),
        correction('inflow', 50, 'scheduled'),
      ],
      cats,
    );
    expect(t).toEqual({ income: 0, expense: 0, net: 0, correctionsIn: 700, correctionsOut: 200 });
  });
  it('leaves Transfers out', () => {
    const t = accountPeriodTotals([standardEntry({ kind: 'transfer', categoryId: null })], cats);
    expect(t).toMatchObject({ income: 0, expense: 0, net: 0 });
  });
  it('is all zero for no Entries', () => {
    expect(accountPeriodTotals([], cats)).toEqual({
      income: 0,
      expense: 0,
      net: 0,
      correctionsIn: 0,
      correctionsOut: 0,
    });
  });
  it('makes Expense, Net and Corrections too large past 2^53 − 1', () => {
    const big = Number.MAX_SAFE_INTEGER;
    const t = accountPeriodTotals(
      [
        standardEntry({ amount: m(big) }),
        standardEntry({ amount: m(big) }),
        correction('inflow', big),
        correction('inflow', big),
        correction('outflow', 5),
      ],
      cats,
    );
    expect(t).toEqual({
      income: 0,
      expense: 'too-large',
      net: 'too-large',
      correctionsIn: 'too-large',
      correctionsOut: 5,
    });
  });
});
