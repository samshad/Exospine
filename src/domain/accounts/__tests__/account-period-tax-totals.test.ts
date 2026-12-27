import { describe, expect, it } from 'vitest';
import { accountPeriodTotals, minorUnits } from '../..';
import { category, standardEntry } from '../../__tests__/standard-entry-fixtures';

const m = (n: number) => {
  const r = minorUnits(n);
  if (!r.ok) throw new Error('amount');
  return r.value;
};
const cats = [category('food')];
const tax = (
  direction: 'inflow' | 'outflow',
  amount: number,
  status: 'posted' | 'scheduled' = 'posted',
) =>
  standardEntry({
    kind: 'tax-settlement',
    categoryId: null,
    direction,
    amount: m(amount),
    status,
  });

const PAYMENTS = { label: 'Tax payments', plusSign: false, spending: true };
const REFUNDS = { label: 'Tax refunds', plusSign: false, spending: false };
const NOTHING_COUNTED = { income: 0, expense: 0, net: 0, correctionsIn: 0, correctionsOut: 0 };

describe('accountPeriodTotals, tax payments and refunds (#706)', () => {
  it('adds up payments only, outside Income, Expense, Net and corrections', () => {
    const t = accountPeriodTotals([tax('outflow', 12000), tax('outflow', 500)], cats);
    expect(t).toEqual({ ...NOTHING_COUNTED, tax: [{ ...PAYMENTS, value: 12500 }] });
  });
  it('adds up refunds only', () => {
    const t = accountPeriodTotals([tax('inflow', 8000)], cats);
    expect(t).toEqual({ ...NOTHING_COUNTED, tax: [{ ...REFUNDS, value: 8000 }] });
  });
  it('never nets payments and refunds', () => {
    const t = accountPeriodTotals([tax('inflow', 12000), tax('outflow', 12000)], cats);
    expect(t.tax).toEqual([
      { ...PAYMENTS, value: 12000 },
      { ...REFUNDS, value: 12000 },
    ]);
  });
  it('has no tax figures without such a row', () => {
    expect(accountPeriodTotals([standardEntry()], cats)).not.toHaveProperty('tax');
    expect(accountPeriodTotals([tax('outflow', 100, 'scheduled')], cats)).not.toHaveProperty('tax');
  });
  it('makes a payment sum past 2^53 − 1 too large, and leaves the refunds exact', () => {
    const big = Number.MAX_SAFE_INTEGER;
    const t = accountPeriodTotals(
      [tax('outflow', big), tax('outflow', big), tax('inflow', 5)],
      cats,
    );
    expect(t.tax).toEqual([
      { ...PAYMENTS, value: 'too-large' },
      { ...REFUNDS, value: 5 },
    ]);
  });
});
