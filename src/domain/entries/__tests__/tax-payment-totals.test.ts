import { describe, expect, it } from 'vitest';

import {
  countedGroups,
  type CurrencyTotals,
  filteredTotals,
  MAX_MINOR_UNITS,
  minorUnits,
  preTaxTotals,
  summaryRows,
  summaryTooLarge,
  type TotalsGroup,
} from '../..';
import { EUR, USD } from '../../__tests__/standard-entry-fixtures';
import { must } from './transfer-fixtures';

const g = (over: Partial<Omit<TotalsGroup, 'amount'>> & { amount: number }): TotalsGroup => ({
  currency: USD,
  kind: 'standard',
  categoryKind: 'expense',
  direction: 'outflow',
  ...over,
  amount: must(minorUnits(over.amount)),
});
const paid = (amount: number, over: Partial<TotalsGroup> = {}) =>
  g({ kind: 'tax-settlement', categoryKind: null, ...over, amount });
const refunded = (amount: number) => paid(amount, { direction: 'inflow' });
const income = g({ amount: 115_000, categoryKind: 'income', direction: 'inflow' });

const taxLine = (totals: readonly CurrencyTotals[]) =>
  summaryRows(totals)[0]?.tax?.map((part) => [part.label, part.value]) ?? null;

describe('tax payments under the totals (#706)', () => {
  it.each([filteredTotals, preTaxTotals])(
    'keeps them out of Income, Expense and Net, never netted (%o)',
    (totalsOf) => {
      const [t] = totalsOf([income, g({ amount: 23_000 }), paid(12_000), refunded(8_000)]);
      expect(t).toMatchObject({ income: 115_000, expense: 23_000, net: 92_000 });
      expect(taxLine(t === undefined ? [] : [t])).toEqual([
        ['Tax payments', 12_000],
        ['Tax refunds', 8_000],
      ]);
    },
  );

  it.each([
    ['payments', paid(12_000), 'Tax payments', 12_000],
    ['refunds', refunded(8_000), 'Tax refunds', 8_000],
  ] as const)('shows only the %s there are', (_name, group, label, value) => {
    expect(taxLine(filteredTotals([income, group]))).toEqual([[label, value]]);
  });

  it('has no tax line without such a row', () => {
    expect(taxLine(filteredTotals([income]))).toBeNull();
  });

  it('adds several groups of one Direction', () => {
    expect(taxLine(filteredTotals([paid(100), paid(20)]))).toEqual([['Tax payments', 120]]);
  });

  it('gives a currency with only such a payment its tax line and no line of zeros', () => {
    const totals = filteredTotals([g({ amount: 100 }), paid(50, { currency: EUR })]);
    const rows = summaryRows(totals);
    expect(rows.map((row) => [row.currency, row.parts.length])).toEqual([
      [USD, 3],
      [EUR, 0],
    ]);
    expect(rows[1]?.tax?.map((part) => part.value)).toEqual([50]);
    expect(rows[1]?.corrections).toBeNull();
  });

  it('keeps the line of figures that Corrections give beside a payment', () => {
    const [row] = summaryRows(
      filteredTotals([g({ kind: 'balance-correction', categoryKind: null, amount: 7 }), paid(50)]),
    );
    expect(row?.parts.map((part) => part.value)).toEqual([0, 0, 0]);
    expect(row?.tax?.map((part) => part.value)).toEqual([50]);
  });

  it.each([
    ['one group', [{ ...paid(1), amount: 'too-large' as const }]],
    ['the sum', [paid(MAX_MINOR_UNITS), paid(1)]],
  ])('marks a too-large payment as other totals (%s)', (_name, groups) => {
    const rows = summaryRows(filteredTotals(groups));
    expect(rows[0]?.tax?.[0]?.value).toBe('too-large');
    expect(summaryTooLarge(rows)).toBe(true);
  });

  it('leaves them out of cash flow, so such a currency gets no row there', () => {
    expect(filteredTotals(countedGroups([paid(50), refunded(20)]))).toEqual([]);
  });
});
