import { describe, expect, it } from 'vitest';

import {
  autoShowBy,
  bucketCount,
  effectiveShowBy,
  effectiveTrendMode,
  periodOf,
  quarterOf,
  showByChoices,
  minorUnits,
  trendBlocks,
  trendBuckets,
  trendRange,
  trendReadSplit,
  trendLines,
  trendSize,
  weekOf,
  type DateRange,
  type TotalsGroup,
} from '../..';
import { EUR, USD, day } from '../../__tests__/standard-entry-fixtures';
import { must } from '../../entries/__tests__/transfer-fixtures';

const range = (from: string, to: string): DateRange => ({ from: day(from), to: day(to) });
const SUNDAY = 0;
const MONDAY = 1;

describe('trendLines', () => {
  const names = (lines: readonly { line: string }[]) => lines.map((line) => line.line);
  it('names the bars and the extra figures of each mode', () => {
    expect(names(trendLines('income-expense').bars)).toEqual(['income', 'expense']);
    expect(names(trendLines('net').bars)).toEqual(['net']);
    expect(names(trendLines('tax').bars)).toEqual(['tax-collected', 'tax-paid']);
    expect(names(trendLines('tax').extra)).toEqual(['net-tax']);
    expect(trendLines('net').extra).toEqual([]);
  });
});

describe('trendRange', () => {
  const today = day('2026-08-10');
  it('uses the resolved period as it is', () => {
    const march = periodOf('month', day('2026-03-15'));
    expect(trendRange(march, day('2020-01-01'), day('2026-12-01'), today)).toEqual(
      range('2026-03-01', '2026-03-31'),
    );
  });
  it('runs All time from the first Posted Entry to today', () => {
    const allTime = periodOf('all-time', today);
    expect(trendRange(allTime, day('2024-02-11'), day('2026-08-01'), today)).toEqual(
      range('2024-02-11', '2026-08-10'),
    );
  });
  it('gives null for All time with no Posted Entry', () => {
    expect(trendRange(periodOf('all-time', today), null, null, today)).toBeNull();
  });
  it('ends All time on the last Posted date when an Entry is dated after today', () => {
    const allTime = periodOf('all-time', today);
    expect(trendRange(allTime, day('2026-08-01'), day('2026-10-20'), today)).toEqual(
      range('2026-08-01', '2026-10-20'),
    );
  });
  it('keeps bucket sums equal to the totals with a future-dated Entry, by Day, Week and Month', () => {
    const span = trendRange(
      periodOf('all-time', today),
      day('2026-08-05'),
      day('2026-10-20'),
      today,
    );
    if (span === null) throw new Error('no range');
    const dates = [
      ['2026-08-05', 100],
      ['2026-08-10', 200],
      ['2026-10-20', 400],
    ] as const;
    for (const size of ['day', 'week', 'month'] as const) {
      const groups = dates.map(([on, amount]) => ({
        on: day(size === 'month' ? `${on.slice(0, 7)}-01` : on),
        currency: USD,
        kind: 'standard' as const,
        categoryKind: 'expense' as const,
        direction: 'outflow' as const,
        amount: must(minorUnits(amount)),
      }));
      const [block] = trendBlocks(groups, trendBuckets(span, size, MONDAY));
      const sum = block?.points.reduce((n, p) => n + Number(p.totals.expense), 0);
      expect(sum).toBe(700);
    }
  });
  it('never ends before the first Posted Entry', () => {
    expect(
      trendRange(periodOf('all-time', today), day('2026-09-01'), day('2026-09-01'), today),
    ).toEqual(range('2026-09-01', '2026-09-01'));
  });
});

describe('autoShowBy', () => {
  it.each([
    ['2026-08-03', '2026-08-09', 'day'],
    ['2026-08-01', '2026-08-31', 'day'],
    ['2026-08-01', '2026-09-01', 'week'],
    ['2026-01-01', '2026-06-30', 'week'],
    ['2026-01-01', '2026-07-01', 'month'],
    ['2024-01-01', '2026-12-31', 'month'],
    ['2024-01-01', '2027-01-01', 'quarter'],
    ['2020-01-01', '2025-12-31', 'quarter'],
    ['2010-01-01', '2020-12-31', 'year'],
  ] as const)('%s to %s gives %s', (from, to, size) => {
    expect(autoShowBy(range(from, to))).toBe(size);
  });
  it('gives 24 quarters for six years', () => {
    expect(bucketCount(range('2020-01-01', '2025-12-31'), 'quarter', SUNDAY)).toBe(24);
  });
  it('counts calendar quarters, not 3-month spans', () => {
    expect(bucketCount(range('2026-03-15', '2026-04-01'), 'quarter', SUNDAY)).toBe(2);
    expect(bucketCount(range('2026-03-15', '2026-04-01'), 'month', SUNDAY)).toBe(2);
    expect(bucketCount(range('2025-12-31', '2026-01-01'), 'year', SUNDAY)).toBe(2);
  });
  it('gives seven days for a week', () => {
    const week = weekOf(day('2026-08-10'), MONDAY);
    expect(bucketCount(range('2026-08-10', '2026-08-16'), 'day', MONDAY)).toBe(7);
    expect(week.from).toBe(day('2026-08-10'));
  });
});

describe('showByChoices and effectiveShowBy', () => {
  const year = range('2026-01-01', '2026-12-31');
  const long = range('2025-01-01', '2026-02-05'); // 401 days

  it('lists Auto and every size with 366 points or fewer', () => {
    expect(showByChoices(year, SUNDAY)).toEqual([
      'auto',
      'day',
      'week',
      'month',
      'quarter',
      'year',
    ]);
    expect(showByChoices(long, SUNDAY)).toEqual(['auto', 'week', 'month', 'quarter', 'year']);
  });
  it('reads a stored size over 366 points as Auto', () => {
    expect(effectiveShowBy('day', long, SUNDAY)).toBe('auto');
    expect(effectiveShowBy('day', year, SUNDAY)).toBe('day');
    expect(effectiveShowBy('week', long, SUNDAY)).toBe('week');
    expect(effectiveShowBy('auto', long, SUNDAY)).toBe('auto');
  });
  it('turns Auto into the size it picks', () => {
    expect(trendSize('auto', long, SUNDAY)).toBe('month');
    expect(trendSize('auto', range('2026-08-10', '2026-08-16'), SUNDAY)).toBe('day');
    expect(trendSize('week', long, SUNDAY)).toBe('week');
    expect(trendSize('day', long, SUNDAY)).toBe('month');
  });
});

describe('trendBuckets', () => {
  it('gives one bucket per day', () => {
    expect(trendBuckets(range('2026-08-10', '2026-08-12'), 'day', SUNDAY)).toEqual([
      range('2026-08-10', '2026-08-10'),
      range('2026-08-11', '2026-08-11'),
      range('2026-08-12', '2026-08-12'),
    ]);
  });
  it('starts weeks on the first day of the week and clips to the range', () => {
    const r = range('2026-08-05', '2026-08-18'); // Wed to Tue
    expect(trendBuckets(r, 'week', SUNDAY)).toEqual([
      range('2026-08-05', '2026-08-08'),
      range('2026-08-09', '2026-08-15'),
      range('2026-08-16', '2026-08-18'),
    ]);
    expect(trendBuckets(r, 'week', MONDAY)).toEqual([
      range('2026-08-05', '2026-08-09'),
      range('2026-08-10', '2026-08-16'),
      range('2026-08-17', '2026-08-18'),
    ]);
  });
  it('clips calendar months, quarters and years to the range', () => {
    const r = range('2025-11-20', '2026-02-10');
    expect(trendBuckets(r, 'month', SUNDAY)).toEqual([
      range('2025-11-20', '2025-11-30'),
      range('2025-12-01', '2025-12-31'),
      range('2026-01-01', '2026-01-31'),
      range('2026-02-01', '2026-02-10'),
    ]);
    expect(trendBuckets(r, 'quarter', SUNDAY)).toEqual([
      range('2025-11-20', '2025-12-31'),
      range('2026-01-01', '2026-02-10'),
    ]);
    expect(trendBuckets(r, 'year', SUNDAY)).toEqual([
      range('2025-11-20', '2025-12-31'),
      range('2026-01-01', '2026-02-10'),
    ]);
  });
  it('matches bucketCount', () => {
    const r = range('2024-02-11', '2026-08-10');
    for (const size of ['day', 'week', 'month', 'quarter', 'year'] as const) {
      expect(trendBuckets(r, size, MONDAY)).toHaveLength(bucketCount(r, size, MONDAY));
    }
  });
});

describe('effectiveTrendMode', () => {
  it('reads Tax as Income & expenses while Tax is off', () => {
    expect(effectiveTrendMode('tax', false)).toBe('income-expense');
    expect(effectiveTrendMode('tax', true)).toBe('tax');
    expect(effectiveTrendMode('net', false)).toBe('net');
  });
});

describe('trendReadSplit', () => {
  it('reads days for Day and Week, months otherwise', () => {
    expect(trendReadSplit('day')).toBe('day');
    expect(trendReadSplit('week')).toBe('day');
    expect(trendReadSplit('month')).toBe('month');
    expect(trendReadSplit('quarter')).toBe('month');
    expect(trendReadSplit('year')).toBe('month');
  });
});

describe('trendBlocks', () => {
  const group = (
    on: string,
    amount: number,
    over: Partial<TotalsGroup> = {},
  ): TotalsGroup & { on: ReturnType<typeof day> } => ({
    on: day(on),
    currency: USD,
    kind: 'standard',
    categoryKind: 'expense',
    direction: 'outflow',
    amount: must(minorUnits(amount)),
    ...over,
  });
  const buckets = trendBuckets(range('2026-03-01', '2026-03-03'), 'day', SUNDAY);

  it('fills every bucket, empty ones with zero', () => {
    const [block] = trendBlocks([group('2026-03-02', 500)], buckets);
    expect(block?.currency).toBe(USD);
    expect(block?.points.map((p) => p.bucket)).toEqual(buckets);
    expect(block?.points.map((p) => p.totals.expense)).toEqual([0, 500, 0]);
    expect(block?.points[0]?.totals.currency).toBe(USD);
    expect(block?.points[0]?.totals.net).toBe(0);
    expect(block?.points[2]?.totals).toEqual({
      currency: USD,
      income: 0,
      expense: 0,
      net: 0,
      taxCollected: 0,
      taxPaid: 0,
      netTax: 0,
    });
  });
  it('sums a bucket of several days through reportTotals', () => {
    const month = trendBuckets(range('2026-03-01', '2026-03-31'), 'month', SUNDAY);
    const [block] = trendBlocks(
      [
        group('2026-03-02', 500),
        group('2026-03-20', 250),
        group('2026-03-05', 1000, { categoryKind: 'income', direction: 'inflow' }),
      ],
      month,
    );
    expect(block?.points).toHaveLength(1);
    expect(block?.points[0]?.totals).toMatchObject({ income: 1000, expense: 750, net: 250 });
  });
  it('gives one block per currency, A to Z', () => {
    const blocks = trendBlocks(
      [group('2026-03-01', 1, { currency: USD }), group('2026-03-01', 2, { currency: EUR })],
      buckets,
    );
    expect(blocks.map((b) => b.currency)).toEqual([EUR, USD]);
    expect(blocks.every((b) => b.points.length === 3)).toBe(true);
  });
  it('drops a day outside every bucket and gives no block for no groups', () => {
    expect(trendBlocks([], buckets)).toEqual([]);
    const [block] = trendBlocks([group('2026-04-01', 500)], buckets);
    expect(block?.points.map((p) => p.totals.expense)).toEqual([0, 0, 0]);
  });
  it('counts a month group dated before a mid-month range start in the first bucket', () => {
    // All time from a first Posted Entry on 2024-02-11: the month read dates February 2024-02-01.
    const months = trendBuckets(range('2024-02-11', '2024-04-10'), 'month', SUNDAY);
    const [block] = trendBlocks(
      [group('2024-02-01', 700), group('2024-03-01', 200), group('2024-04-01', 50)],
      months,
    );
    expect(block?.points.map((p) => p.totals.expense)).toEqual([700, 200, 50]);
  });
  it('keeps quarter buckets whole for a month-split read', () => {
    const q = trendBuckets(range('2026-01-01', '2026-06-30'), 'quarter', SUNDAY);
    const [block] = trendBlocks([group('2026-02-01', 100), group('2026-04-01', 300)], q);
    expect(block?.points.map((p) => p.totals.expense)).toEqual([100, 300]);
    expect(quarterOf(day('2026-02-01')).from).toBe(q[0]?.from);
  });
});
