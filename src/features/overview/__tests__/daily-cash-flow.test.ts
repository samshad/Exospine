import {
  type CivilDate,
  countedGroups,
  type CurrencyCode,
  type DayTotalsGroup,
  type MinorUnits,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { dailyCashFlow } from '../model/daily-cash-flow';

const december = { from: '2026-12-01' as CivilDate, to: '2026-12-31' as CivilDate };
const CAD = 'CAD' as CurrencyCode;
const USD = 'USD' as CurrencyCode;

function group(
  day: string,
  over: Partial<Omit<DayTotalsGroup, 'amount'>> & { amount: number | 'too-large' },
): DayTotalsGroup {
  return {
    day: day as CivilDate,
    currency: CAD,
    kind: 'standard',
    categoryKind: 'expense',
    direction: 'outflow',
    ...over,
    amount: over.amount as MinorUnits,
  };
}
const income = (day: string, amount: number, currency = CAD) =>
  group(day, { amount, currency, categoryKind: 'income', direction: 'inflow' });

const text = (currency: CurrencyCode) => ({
  amount: (value: number | 'too-large') =>
    value === 'too-large' ? 'Too large to show' : `${currency} ${String(value)}`,
  tick: (value: number) => String(value),
});
const fold = (groups: DayTotalsGroup[], main: CurrencyCode | null = CAD) =>
  dailyCashFlow(groups, december, main, text);

describe('dailyCashFlow', () => {
  it('makes one column per day with Income and Spending bars, and no bar on a zero day', () => {
    const [chart] = fold([income('2026-12-03', 500), group('2026-12-03', { amount: 120 })]);
    expect(chart?.income).toHaveLength(31);
    expect(chart?.income[2]).toBe(500);
    expect(chart?.spending[2]).toBe(120);
    expect(chart?.income[0]).toBeNull();
    expect(chart?.spending[0]).toBeNull();
  });

  it('nets a Refund off Spending and leaves out Transfers and Balance Corrections', () => {
    const [chart] = fold([
      group('2026-12-05', { amount: 1000 }),
      group('2026-12-05', { amount: 300, direction: 'inflow' }),
      group('2026-12-05', { amount: 9000, kind: 'transfer', categoryKind: null }),
      group('2026-12-05', {
        amount: 77,
        kind: 'balance-correction',
        categoryKind: null,
        direction: 'inflow',
      }),
    ]);
    expect(chart?.spending[4]).toBe(700);
    expect(chart?.income[4]).toBeNull();
  });

  it('gives a currency with only corrections or Transfers no chart, and puts the Main Currency first', () => {
    const charts = fold(
      [
        group('2026-12-05', { amount: 5, currency: USD }),
        group('2026-12-06', { amount: 5, currency: CAD }),
        group('2026-12-06', { amount: 5, currency: 'EUR' as CurrencyCode, kind: 'transfer' }),
        group('2026-12-06', {
          amount: 5,
          currency: 'GBP' as CurrencyCode,
          kind: 'balance-correction',
          categoryKind: null,
        }),
      ],
      USD,
    );
    expect(charts.map((chart) => chart.currency)).toEqual(['USD', 'CAD']);
  });

  it('draws no bar for a too-large day and the table cell reads Too large to show', () => {
    const [chart] = fold([group('2026-12-02', { amount: 'too-large' })]);
    expect(chart?.spending[1]).toBeNull();
    expect(chart?.table.rows[1]?.cells).toEqual(['2', 'CAD 0', 'Too large to show']);
    expect(chart?.names[1]).toContain('Spending Too large to show');
  });

  it('labels each column with its day number, names it by its full date and titles the chart', () => {
    const [chart] = fold([group('2026-12-02', { amount: 5 })]);
    expect(chart?.labels).toHaveLength(31);
    expect(chart?.labels.slice(0, 3)).toEqual(['1', '2', '3']);
    expect(chart?.labels[30]).toBe('31');
    expect(chart?.names[1]).toBe('Wednesday, December 2, 2026: Income CAD 0, Spending CAD 5');
    expect(chart?.title).toBe('December cash flow (CAD)');
    expect(chart?.table.columns).toEqual(['Day', 'Income', 'Spending']);
    expect(chart?.table.rows).toHaveLength(31);
  });

  it('counts the same groups as the rows view', () => {
    const groups = [
      group('2026-12-05', { amount: 1, kind: 'balance-correction', categoryKind: null }),
      group('2026-12-05', { amount: 2 }),
    ];
    expect(countedGroups(groups)).toHaveLength(1);
  });
});
