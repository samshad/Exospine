import { describe, expect, it } from 'vitest';

import { minorUnits, reportTotals, reportTotalsTooLarge, TOO_LARGE, type TotalsGroup } from '../..';
import { EUR, USD } from '../../__tests__/standard-entry-fixtures';
import { must } from '../../entries/__tests__/transfer-fixtures';

const m = (n: number) => must(minorUnits(n));
const g = (
  over: Partial<Omit<TotalsGroup, 'amount' | 'tax'>> & { amount: number; tax?: number },
): TotalsGroup => {
  const { amount, tax, ...rest } = over;
  return {
    currency: USD,
    kind: 'standard',
    categoryKind: 'expense',
    direction: 'outflow',
    ...rest,
    amount: m(amount),
    ...(tax === undefined ? {} : { tax: m(tax) }),
  };
};
const income = { categoryKind: 'income' as const, direction: 'inflow' as const };

describe('reportTotals', () => {
  it('gives Income, Expense, Net and the tax on each Side', () => {
    const [t] = reportTotals([
      g({ ...income, amount: 10_000, tax: 1_300 }),
      g({ amount: 4_000, tax: 520 }),
    ]);
    expect(t).toEqual({
      currency: USD,
      income: 10_000,
      expense: 4_000,
      net: 6_000,
      taxCollected: 1_300,
      taxPaid: 520,
      netTax: 780,
    });
  });

  it('lets a Refund lower its own Side amount and tax', () => {
    const [t] = reportTotals([
      g({ amount: 4_000, tax: 520 }),
      g({ amount: 1_000, tax: 130, direction: 'inflow' }),
      g({ ...income, amount: 5_000, tax: 650 }),
      g({ ...income, amount: 500, tax: 65, direction: 'outflow' }),
    ]);
    expect(t).toMatchObject({
      income: 4_500,
      expense: 3_000,
      taxCollected: 585,
      taxPaid: 390,
      netTax: 195,
    });
  });

  it('reads a missing tax as none', () => {
    expect(reportTotals([g({ amount: 700 })])[0]).toMatchObject({
      taxPaid: 0,
      taxCollected: 0,
      netTax: 0,
    });
  });

  it('can be negative', () => {
    expect(reportTotals([g({ amount: 700 })])[0]).toMatchObject({ net: -700 });
  });

  it('drops Corrections and rows without a Side', () => {
    expect(
      reportTotals([
        g({ amount: 100 }),
        g({ amount: 999, kind: 'balance-correction' }),
        g({ amount: 999, kind: 'transfer', categoryKind: null }),
      ]),
    ).toEqual([expect.objectContaining({ expense: 100, income: 0 })]);
  });

  it('counts a loan-principal total as neither Income nor Expense', () => {
    const [t] = reportTotals([
      g({ amount: 100 }),
      g({ amount: 999, kind: 'loan-principal' }),
      g({ ...income, amount: 888, kind: 'loan-principal' }),
    ]);
    expect(t).toMatchObject({ income: 0, expense: 100 });
  });

  it('keeps one line per currency, A to Z whatever order they come in', () => {
    const totals = reportTotals([g({ amount: 1, currency: USD }), g({ amount: 2, currency: EUR })]);
    expect(totals.map((t) => t.currency)).toEqual([EUR, USD]);
  });

  it('is empty for no groups', () => {
    expect(reportTotals([])).toEqual([]);
    expect(reportTotalsTooLarge([])).toBe(false);
  });

  it('shows too large for any figure that cannot be held, and what depends on it', () => {
    const big: TotalsGroup = { ...g({ amount: 1 }), amount: TOO_LARGE, tax: TOO_LARGE };
    const [t] = reportTotals([big, g({ ...income, amount: 5, tax: 1 })]);
    expect(t).toMatchObject({
      expense: TOO_LARGE,
      net: TOO_LARGE,
      taxPaid: TOO_LARGE,
      netTax: TOO_LARGE,
      income: 5,
      taxCollected: 1,
    });
    expect(reportTotalsTooLarge(reportTotals([big]))).toBe(true);
    expect(reportTotalsTooLarge(reportTotals([g({ amount: 5 })]))).toBe(false);
  });
});
