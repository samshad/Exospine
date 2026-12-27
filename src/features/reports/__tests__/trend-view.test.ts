import {
  type CivilDate,
  type CurrencyCode,
  monthDay,
  type ReportTotals,
  TOO_LARGE,
  type TotalAmount,
  type TrendBlock,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import type { ChartFormat } from '../model/account-year-data';
import {
  bucketLabel,
  showByOptions,
  trendChart,
  trendModeOptions,
  trendTooLarge,
} from '../model/trend-view';

const day = (value: string) => value as CivilDate;
const totals = (over: Partial<ReportTotals> = {}): ReportTotals => ({
  currency: 'CAD' as CurrencyCode,
  income: 0,
  expense: 0,
  net: 0,
  taxCollected: 0,
  taxPaid: 0,
  netTax: 0,
  ...over,
});
const block = (points: ReportTotals[], size = 1): TrendBlock => ({
  currency: 'CAD' as CurrencyCode,
  points: points.map((t, i) => ({
    bucket: {
      from: day(`2026-12-${String(1 + i * size).padStart(2, '0')}`),
      to: day(`2026-12-${String(1 + i * size + size - 1).padStart(2, '0')}`),
    },
    totals: t,
  })),
});
const FORMAT: ChartFormat = {
  amountText: (amount: TotalAmount, signed) => `${signed === true ? '+' : ''}$${String(amount)}`,
  shortText: (minor) => `s${String(minor)}`,
};
const DATA = block([
  totals({ income: 500, expense: 200, net: 300, taxCollected: 50, netTax: 50 }),
  totals(),
]);

describe('trend view model', () => {
  it('offers Tax only while Tax is on', () => {
    expect(trendModeOptions(false).map((o) => o.label)).toEqual(['Income & expenses', 'Net only']);
    expect(trendModeOptions(true).map((o) => o.value)).toEqual(['income-expense', 'net', 'tax']);
  });

  it('offers Auto and the sizes that fit, Day dropped past a year', () => {
    const short = showByOptions({ from: day('2026-12-01'), to: day('2026-12-07') }, 0);
    expect(short.map((o) => o.label)).toContain('Day');
    const long = showByOptions({ from: day('2020-01-01'), to: day('2026-12-07') }, 0);
    expect(long.map((o) => o.label)).not.toContain('Day');
    expect(long[0]?.label).toBe('Auto');
  });

  it('labels days and weeks by their first day, months by name', () => {
    const bucket = { from: day('2026-12-01'), to: day('2026-12-31') };
    expect(bucketLabel(bucket, 'day')).toBe(monthDay(day('2026-12-01')));
    expect(bucketLabel(bucket, 'week')).toBe(monthDay(day('2026-12-01')));
    expect(bucketLabel(bucket, 'month')).toMatch(/Dec/);
  });

  it('draws Income and Expense bars, skips zero and reads the last bucket', () => {
    const chart = trendChart(DATA, 'income-expense', 'day', FORMAT);
    expect(chart.title).toBe('Income & expenses (CAD)');
    expect(chart.series.map((s) => [s.key, s.points])).toEqual([
      ['income', [500, null]],
      ['expense', [200, null]],
    ]);
    expect(chart.readout(null)?.lines.map((l) => l.label)).toEqual(['Income', 'Expense']);
    expect(chart.readout(0)?.lines.map((l) => l.value)).toEqual(['$500', '$200']);
    expect(chart.axis.ticks(5)).toBe('s5');
    expect(chart.table.columns).toEqual(['Period', 'Income', 'Expense']);
    expect(chart.table.rows).toHaveLength(2);
  });

  it('draws one Net bar in Net only', () => {
    const chart = trendChart(DATA, 'net', 'day', FORMAT);
    expect(chart.series.map((s) => s.key)).toEqual(['net']);
    expect(chart.title).toBe('Net only (CAD)');
  });

  it('draws Tax bars and adds Net tax to the readout and table only', () => {
    const chart = trendChart(DATA, 'tax', 'day', FORMAT);
    expect(chart.series.map((s) => s.key)).toEqual(['tax-collected', 'tax-paid']);
    expect(chart.readout(0)?.lines.map((l) => l.label)).toContain('Net tax');
    expect(chart.table.columns).toContain('Net tax');
  });

  it('keeps a too-large amount off the chart and reports it', () => {
    const big = block([totals({ income: TOO_LARGE })]);
    expect(trendChart(big, 'income-expense', 'day', FORMAT).series[0]?.points).toEqual([null]);
    expect(trendTooLarge([big], 'income-expense')).toBe(true);
    expect(trendTooLarge([DATA], 'income-expense')).toBe(false);
    expect(trendTooLarge([big], 'net')).toBe(false);
  });

  it('thins the axis labels past twelve buckets', () => {
    const many = block(Array.from({ length: 30 }, () => totals()));
    expect(trendChart(many, 'net', 'day', FORMAT).axis.labelStep).toBe(3);
    expect(trendChart(DATA, 'net', 'day', FORMAT).axis.labelStep).toBe(1);
  });
});
