import { describe, expect, it } from 'vitest';

import {
  ACCOUNT_YEAR_CSV_HEADERS,
  type AccountYearMonth,
  type BenchmarkRow,
  CATEGORY_CSV_HEADERS,
  csvTotal,
  currencyInfoFor,
  encodeAccountYearCsv,
  encodeCategoryReportCsv,
  encodeSummaryCsv,
  periodOf,
  SUMMARY_CSV_HEADERS,
  type SummaryBlock,
} from '../..';
import { category, EUR, USD, day } from '../../__tests__/standard-entry-fixtures';

const block = (over: Partial<SummaryBlock> = {}): SummaryBlock => ({
  currency: USD,
  income: 100_000,
  expense: 123_450,
  net: -23_450,
  lent: 50_000,
  borrowed: 0,
  overdueIn: 0,
  overdueOut: 34_000,
  dueLaterIn: 1_000,
  dueLaterOut: 2_000,
  ...over,
});
const march = periodOf('month', day('2026-03-15'));

describe('encodeSummaryCsv', () => {
  it('writes BOM, CRLF, the header and one row per currency', () => {
    const csv = encodeSummaryCsv([block(), block({ currency: EUR })], march, currencyInfoFor);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe(
      '\uFEFFperiod_from,period_to,currency,income,expense,net,overdue_in,overdue_out,due_later_in,due_later_out,lent,borrowed',
    );
    expect(lines[0]?.replace('\uFEFF', '').split(',')).toEqual(SUMMARY_CSV_HEADERS);
    expect(lines).toHaveLength(4);
    expect(lines[1]).toBe(
      '2026-03-01,2026-03-31,USD,1000.00,1234.50,-234.50,0.00,340.00,10.00,20.00,500.00,0.00',
    );
    expect(lines[3]).toBe('');
  });
  it('leaves both dates empty for All time', () => {
    const csv = encodeSummaryCsv(
      [block()],
      periodOf('all-time', day('2026-03-15')),
      currencyInfoFor,
    );
    expect(csv.split('\r\n')[1]?.startsWith(',,USD,')).toBe(true);
  });
  it('writes too-large for a figure too large to count', () => {
    const csv = encodeSummaryCsv(
      [block({ income: 'too-large', net: 'too-large' })],
      march,
      currencyInfoFor,
    );
    expect(csv.split('\r\n')[1]).toContain('USD,too-large,1234.50,too-large,');
  });
  it('leaves lent and borrowed empty when hidden', () => {
    const csv = encodeSummaryCsv([block({ lent: null, borrowed: null })], march, currencyInfoFor);
    expect(csv.split('\r\n')[1]?.endsWith('20.00,,')).toBe(true);
  });
  it('runs every cell through the formula guard, keeping a negative net a plain number', () => {
    const hostile = '=CMD' as SummaryBlock['currency'];
    const csv = encodeSummaryCsv([block({ currency: hostile })], march, () => currencyInfoFor(USD));
    expect(csv.split('\r\n')[1]).toBe(
      "2026-03-01,2026-03-31,'=CMD,1000.00,1234.50,-234.50,0.00,340.00,10.00,20.00,500.00,0.00",
    );
  });
  it('writes an empty file body for no blocks', () => {
    expect(encodeSummaryCsv([], march, currencyInfoFor).split('\r\n')).toHaveLength(2);
  });
});

const yearMonth = (
  month: string,
  closing: AccountYearMonth['closing'],
  change: AccountYearMonth['change'],
): AccountYearMonth => ({
  month: day(month),
  closing,
  change,
  note: null,
  tag: null,
});

describe('encodeAccountYearCsv', () => {
  it('writes BOM, CRLF, the header and one row per month with signed amounts', () => {
    const csv = encodeAccountYearCsv(
      [yearMonth('2026-01-01', 12_345, 12_345), yearMonth('2026-02-01', -500, -12_845)],
      currencyInfoFor(USD),
    );
    expect(csv.startsWith('﻿')).toBe(true);
    const lines = csv.split('\r\n');
    expect(lines[0]?.replace('﻿', '').split(',')).toEqual(ACCOUNT_YEAR_CSV_HEADERS);
    expect(lines[0]).toContain('month,currency,closing_balance,change');
    expect(lines.slice(1, 3)).toEqual(['2026-01,USD,123.45,123.45', '2026-02,USD,-5.00,-128.45']);
  });
  it('writes too-large for a figure too large to count', () => {
    const csv = encodeAccountYearCsv(
      [yearMonth('2026-02-01', 'too-large', 'too-large')],
      currencyInfoFor(USD),
    );
    expect(csv.split('\r\n')[1]).toBe('2026-02,USD,too-large,too-large');
  });
});

describe('encodeCategoryReportCsv', () => {
  const row = (name: string, current: BenchmarkRow['current'], over: Partial<BenchmarkRow> = {}) =>
    ({
      category: category(name, { name }),
      current,
      average: null,
      change: { kind: 'new' },
      percent: 0,
      subcategories: [],
      ...over,
    }) satisfies BenchmarkRow;
  const input = {
    month: day('2026-03-01'),
    kind: 'expense' as const,
    lookBack: 12 as const,
    currency: currencyInfoFor(USD),
  };

  it('writes the header and one row per Benchmarks row, in order, with the screen figures', () => {
    const csv = encodeCategoryReportCsv(
      [
        row('Rent', 100_000, { average: 90_000, change: { kind: 'percent', value: 11 } }),
        row('Coffee', 500),
        row('Clothes', -5_000, { average: 8_000, change: { kind: 'percent', value: -163 } }),
        row('Gym', 0, { change: { kind: 'none' } }),
      ],
      input,
    );
    const lines = csv.split('\r\n');
    expect(lines[0]?.replace('﻿', '').split(',')).toEqual(CATEGORY_CSV_HEADERS);
    expect(lines.slice(1, 5)).toEqual([
      '2026-03,expense,USD,Rent,1000.00,900.00,12,11',
      '2026-03,expense,USD,Coffee,5.00,,12,',
      '2026-03,expense,USD,Clothes,-50.00,80.00,12,-163',
      '2026-03,expense,USD,Gym,0.00,,12,',
    ]);
  });
  it('writes income as the kind and too-large cells, and a too-large average with no change', () => {
    const csv = encodeCategoryReportCsv(
      [row('Pay', 'too-large', { average: 'too-large', change: { kind: 'none' } })],
      { ...input, kind: 'income', lookBack: 3 },
    );
    expect(csv.split('\r\n')[1]).toBe('2026-03,income,USD,Pay,too-large,too-large,3,');
  });
});

describe('csvTotal', () => {
  it('formats exact amounts and keeps the too-large token', () => {
    expect(csvTotal(123_450, currencyInfoFor(USD))).toBe('1234.50');
    expect(csvTotal(-5, currencyInfoFor(USD))).toBe('-0.05');
    expect(csvTotal('too-large', currencyInfoFor(USD))).toBe('too-large');
  });
});
