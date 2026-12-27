import { describe, expect, it } from 'vitest';

import {
  isSummaryEmpty,
  loanAsOf,
  periodOf,
  REPORT_POLICY,
  summaryBlocks,
  type CurrencyTotals,
  type LoanCurrencyTotals,
} from '../..';
import { EUR, USD, day } from '../../__tests__/standard-entry-fixtures';

const totals = (
  over: Partial<CurrencyTotals> & Pick<CurrencyTotals, 'currency'>,
): CurrencyTotals => ({
  income: 0,
  expense: 0,
  net: 0,
  correctionsIn: null,
  correctionsOut: null,
  ...over,
});
const loan = (
  over: Partial<LoanCurrencyTotals> & Pick<LoanCurrencyTotals, 'currency'>,
): LoanCurrencyTotals => ({
  lent: 0,
  borrowed: 0,
  lentUnsettled: 0,
  borrowedUnsettled: 0,
  soonestDue: null,
  ...over,
});

describe('summaryBlocks', () => {
  it('keeps currencies apart, A to Z', () => {
    const blocks = summaryBlocks(
      [
        totals({ currency: USD, income: 100, expense: 30, net: 70 }),
        totals({ currency: EUR, income: 5, net: 5 }),
      ],
      [],
      [],
      null,
    );
    expect(blocks.map((b) => b.currency)).toEqual([EUR, USD]);
    expect(blocks[1]).toMatchObject({ income: 100, expense: 30, net: 70 });
    expect(blocks[0]).toMatchObject({ income: 5, expense: 0, net: 5 });
  });
  it('gives a currency with only waiting money 0 totals', () => {
    const [block] = summaryBlocks(
      [],
      [totals({ currency: EUR, income: 9, expense: 340 })],
      [totals({ currency: EUR, income: 1, expense: 2 })],
      null,
    );
    expect(block).toEqual({
      currency: EUR,
      income: 0,
      expense: 0,
      net: 0,
      lent: null,
      borrowed: null,
      overdueIn: 9,
      overdueOut: 340,
      dueLaterIn: 1,
      dueLaterOut: 2,
    });
  });
  it('gives null Lent and Borrowed when loans are null, and 0 for a missing currency', () => {
    const realized = [totals({ currency: USD }), totals({ currency: EUR })];
    const hidden = summaryBlocks(realized, [], [], null);
    expect(hidden.map((b) => [b.lent, b.borrowed])).toEqual([
      [null, null],
      [null, null],
    ]);
    const shown = summaryBlocks(
      realized,
      [],
      [],
      [loan({ currency: USD, lent: 500, borrowed: 20 })],
    );
    expect(shown.map((b) => [b.currency, b.lent, b.borrowed])).toEqual([
      [EUR, 0, 0],
      [USD, 500, 20],
    ]);
  });
  it('adds a currency found only in the loans while a Loan is still owed', () => {
    const owed = summaryBlocks([], [], [], [loan({ currency: EUR, lent: 7, lentUnsettled: 1 })]);
    expect(owed).toHaveLength(1);
    const owe = summaryBlocks(
      [],
      [],
      [],
      [loan({ currency: EUR, borrowed: 7, borrowedUnsettled: 1 })],
    );
    expect(owe).toHaveLength(1);
  });
  it('adds no block for a currency whose Loans are all settled', () => {
    const blocks = summaryBlocks([], [], [], [loan({ currency: EUR })]);
    expect(blocks).toEqual([]);
    expect(isSummaryEmpty(blocks)).toBe(true);
  });
  it('carries tax payments and refunds, and marks a currency that has nothing else', () => {
    const blocks = summaryBlocks(
      [
        totals({ currency: EUR, taxPayments: 12, taxOnly: true }),
        totals({ currency: USD, income: 5, net: 5, taxRefunds: 3 }),
      ],
      [],
      [],
      null,
    );
    expect(blocks[0]).toMatchObject({ income: 0, net: 0, taxPayments: 12, taxAlone: true });
    expect(blocks[0]).not.toHaveProperty('taxRefunds');
    expect(blocks[1]).toMatchObject({ taxRefunds: 3 });
    expect(blocks[1]).not.toHaveProperty('taxAlone');
  });
  it('does not mark tax beside waiting money or an owed Loan', () => {
    const paid = [totals({ currency: EUR, taxPayments: 12, taxOnly: true })];
    const late = [totals({ currency: EUR, expense: 1 })];
    const owed = [loan({ currency: EUR, lent: 7, lentUnsettled: 1 })];
    for (const [block] of [
      summaryBlocks(paid, late, [], null),
      summaryBlocks(paid, [], late, null),
      summaryBlocks(paid, [], [], owed),
    ])
      expect(block).not.toHaveProperty('taxAlone');
  });
  it('is empty with no block', () => {
    expect(isSummaryEmpty(summaryBlocks([], [], [], null))).toBe(true);
    expect(isSummaryEmpty(summaryBlocks([totals({ currency: USD })], [], [], null))).toBe(false);
  });
});

describe('loanAsOf', () => {
  const today = day('2026-04-10');
  it('is the last day of a period that ended before today', () => {
    expect(loanAsOf(periodOf('month', day('2026-03-15')), today)).toBe('2026-03-31');
    expect(loanAsOf(periodOf('year', day('2025-06-01')), today)).toBe('2025-12-31');
  });
  it('is today when the period runs past today, or for All time', () => {
    expect(loanAsOf(periodOf('month', today), today)).toBe(today);
    expect(loanAsOf(periodOf('year', today), today)).toBe(today);
    expect(loanAsOf(periodOf('all-time', today), today)).toBe(today);
  });
});

describe('REPORT_POLICY', () => {
  it('counts Realized money, except Account Year which counts Balance', () => {
    expect(REPORT_POLICY).toEqual({
      'monthly-ledger': 'realized',
      'account-year': 'balance',
      category: 'realized',
      summary: 'realized',
      custom: 'realized',
    });
  });
});
