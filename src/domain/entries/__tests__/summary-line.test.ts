import type { CurrencyCode, CurrencyTotals } from '@/domain';
import { describe, expect, it } from 'vitest';

import { summaryRows, summaryTooLarge } from '../summary-line';

const cad = 'CAD' as CurrencyCode;
const total = (over: Partial<CurrencyTotals>): CurrencyTotals => ({
  currency: cad,
  income: 1000,
  expense: 400,
  net: 600,
  correctionsIn: null,
  correctionsOut: null,
  ...over,
});

describe('summaryRows', () => {
  it('gives Income, Expense and Net for each currency', () => {
    const rows = summaryRows([total({}), total({ currency: 'USD' as CurrencyCode })]);
    expect(rows.map((r) => r.parts.map((p) => p.label))).toEqual([
      ['Income', 'Expense', 'Net'],
      ['Income', 'Expense', 'Net'],
    ]);
    expect(rows.map((r) => r.currency)).toEqual(['CAD', 'USD']);
  });

  it('shows Expense and Corrections out as Outflows', () => {
    const rows = summaryRows([total({ correctionsIn: 500, correctionsOut: 200 })]);
    expect(rows[0]?.parts[1]).toEqual({
      label: 'Expense',
      value: 400,
      plusSign: false,
      spending: true,
    });
    expect(rows[0]?.corrections?.[1]).toEqual({
      label: 'out',
      value: 200,
      plusSign: false,
      spending: true,
    });
  });

  it('adds Corrections in / out under its own currency only when the totals hold corrections', () => {
    expect(summaryRows([total({})])[0]?.corrections).toBeNull();
    const rows = summaryRows([
      total({ correctionsIn: 500, correctionsOut: 0 }),
      total({ currency: 'EUR' as CurrencyCode }),
    ]);
    expect(rows.map((r) => r.currency)).toEqual(['CAD', 'EUR']);
    expect(rows[1]?.corrections).toBeNull();
    expect(rows[0]?.corrections).toEqual([
      { label: 'Corrections in', value: 500, plusSign: false, spending: false },
      { label: 'out', value: 0, plusSign: false, spending: true },
    ]);
  });

  it('is empty with no totals', () => {
    expect(summaryRows([])).toEqual([]);
  });
});

describe('summaryTooLarge', () => {
  it('finds a too-large figure', () => {
    expect(summaryTooLarge(summaryRows([total({})]))).toBe(false);
    expect(summaryTooLarge(summaryRows([total({ expense: 'too-large', net: 'too-large' })]))).toBe(
      true,
    );
    expect(
      summaryTooLarge(summaryRows([total({ correctionsIn: 'too-large', correctionsOut: 0 })])),
    ).toBe(true);
    expect(summaryTooLarge([])).toBe(false);
  });
});
