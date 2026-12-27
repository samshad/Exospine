import { describe, expect, it } from 'vitest';

import {
  currencyInfoFor,
  encodeBreakdownCsv,
  encodeCompareCsv,
  encodeTrendCsv,
  parseCategoryId,
  TOO_LARGE,
  type BreakdownBlock,
  type BreakdownRowKey,
  type CompareBlock,
  type ReportBreakdownRow,
  type ReportTotals,
  type TrendBlock,
} from '../..';
import { day, EUR, USD } from '../../__tests__/standard-entry-fixtures';
import { must } from '../../entries/__tests__/transfer-fixtures';

const totals = (over: Partial<ReportTotals> = {}): ReportTotals => ({
  currency: USD,
  income: 100_000,
  expense: 123_450,
  net: -23_450,
  taxCollected: 13_000,
  taxPaid: 16_050,
  netTax: -3_050,
  ...over,
});
const food = must(parseCategoryId('food'));
const labels = (key: BreakdownRowKey): string =>
  key.kind === 'category' ? (key.id === null ? 'No category' : 'Food, "fresh"') : key.kind;
const row = (
  key: BreakdownRowKey,
  over: Partial<ReportTotals> = {},
  children: readonly ReportBreakdownRow[] = [],
): ReportBreakdownRow => ({ key, totals: totals(over), children });
const block = (rows: readonly ReportBreakdownRow[], currency = USD): BreakdownBlock => ({
  currency,
  total: totals({ currency }),
  rows,
});
const lines = (csv: string): string[] => csv.replace('﻿', '').split('\r\n');
const input = (over: Partial<Parameters<typeof encodeBreakdownCsv>[1]> = {}) => ({
  keys: { groupBy: 'main-category', thenBy: 'none' } as const,
  labels,
  taxOn: false,
  info: currencyInfoFor,
  ...over,
});

describe('encodeBreakdownCsv', () => {
  it('writes the Group by column and one row per group, Tax off', () => {
    const csv = encodeBreakdownCsv(
      [block([row({ kind: 'category', id: food }), row({ kind: 'category', id: null })])],
      input(),
    );
    expect(csv.startsWith('﻿')).toBe(true);
    expect(lines(csv).slice(0, 3)).toEqual([
      'currency,main_category,income,expense,net',
      'USD,"Food, ""fresh""",1000.00,1234.50,-234.50',
      'USD,No category,1000.00,1234.50,-234.50',
    ]);
  });

  it('adds the three tax columns while Tax is on', () => {
    const csv = encodeBreakdownCsv(
      [block([row({ kind: 'category', id: food })])],
      input({ taxOn: true }),
    );
    expect(lines(csv).slice(0, 2)).toEqual([
      'currency,main_category,income,expense,net,tax_collected,tax_paid,net_tax',
      'USD,"Food, ""fresh""",1000.00,1234.50,-234.50,130.00,160.50,-30.50',
    ]);
  });

  it('writes the group row, then each Then by row under it with the group cell repeated', () => {
    const csv = encodeBreakdownCsv(
      [
        block([
          row({ kind: 'category', id: food }, {}, [
            row({ kind: 'subcategory', mainId: food, id: null }, { income: 0 }),
          ]),
        ]),
      ],
      input({ keys: { groupBy: 'main-category', thenBy: 'subcategory' }, labels: (k) => k.kind }),
    );
    expect(lines(csv).slice(0, 3)).toEqual([
      'currency,main_category,subcategory,income,expense,net',
      'USD,category,,1000.00,1234.50,-234.50',
      'USD,category,subcategory,0.00,1234.50,-234.50',
    ]);
  });

  it('writes date cells as 2026-03, 2026-Q3 and 2026', () => {
    const cells = (kind: 'month' | 'quarter' | 'year', from: string) =>
      lines(
        encodeBreakdownCsv(
          [block([row({ kind, from: day(from) })])],
          input({ keys: { groupBy: kind, thenBy: 'none' } }),
        ),
      ).slice(0, 2);
    expect(cells('month', '2026-03-01')).toEqual([
      'currency,month,income,expense,net',
      'USD,2026-03,1000.00,1234.50,-234.50',
    ]);
    expect(cells('quarter', '2026-07-01')[1]).toBe('USD,2026-Q3,1000.00,1234.50,-234.50');
    expect(cells('year', '2026-01-01')[1]).toBe('USD,2026,1000.00,1234.50,-234.50');
  });

  it('names every Group by column', () => {
    const header = (groupBy: Parameters<typeof encodeBreakdownCsv>[1]['keys']['groupBy']) =>
      lines(encodeBreakdownCsv([], input({ keys: { groupBy, thenBy: 'none' } })))[0];
    expect(header('subcategory')).toBe('currency,subcategory,income,expense,net');
    expect(header('account')).toBe('currency,account,income,expense,net');
    expect(header('book')).toBe('currency,book,income,expense,net');
    expect(header('tax-rate')).toBe('currency,tax_rate,income,expense,net');
  });

  it('writes one block after another, each in its own currency', () => {
    const csv = encodeBreakdownCsv(
      [
        block([row({ kind: 'category', id: null })], EUR),
        block([row({ kind: 'category', id: null })]),
      ],
      input(),
    );
    expect(
      lines(csv)
        .slice(1, 3)
        .map((l) => l.slice(0, 3)),
    ).toEqual(['EUR', 'USD']);
  });

  it('writes too-large, never a wrong number', () => {
    const csv = encodeBreakdownCsv(
      [block([row({ kind: 'category', id: null }, { income: TOO_LARGE, net: TOO_LARGE })])],
      input(),
    );
    expect(lines(csv)[1]).toBe('USD,No category,too-large,1234.50,too-large');
  });
});

describe('encodeCompareCsv', () => {
  const compare = (
    taxOn: boolean,
    over: Partial<CompareBlock['lines'][number]> = {},
  ): CompareBlock => ({
    currency: USD,
    lines: [
      { line: 'income', a: 0, b: 0, difference: 0 },
      { line: 'expense', a: 120_000, b: 95_000, difference: 25_000, ...over },
      { line: 'net', a: -120_000, b: -95_000, difference: -25_000 },
      ...(taxOn ? [{ line: 'net-tax' as const, a: 1, b: 2, difference: -1 }] : []),
    ],
  });

  it('writes the header from the side parts and one row per currency and line', () => {
    const csv = encodeCompareCsv([compare(false)], {
      aHeader: '2026-Q1',
      bHeader: '2025-Q1',
      info: currencyInfoFor,
    });
    expect(lines(csv).slice(0, 4)).toEqual([
      'currency,line,a_2026-Q1,b_2025-Q1,difference',
      'USD,income,0.00,0.00,0.00',
      'USD,expense,1200.00,950.00,250.00',
      'USD,net,-1200.00,-950.00,-250.00',
    ]);
  });

  it('writes the tax lines the block holds with their snake names', () => {
    const csv = encodeCompareCsv([compare(true)], {
      aHeader: 'business',
      bHeader: 'home',
      info: currencyInfoFor,
    });
    expect(lines(csv)[4]).toBe('USD,net_tax,0.01,0.02,-0.01');
  });

  it('quotes a header part that needs it and writes too-large', () => {
    const csv = encodeCompareCsv([compare(false, { difference: TOO_LARGE, a: TOO_LARGE })], {
      aHeader: 'home+design-studio',
      bHeader: 'a,b',
      info: currencyInfoFor,
    });
    expect(lines(csv)[0]).toBe('currency,line,a_home+design-studio,"b_a,b",difference');
    expect(lines(csv)[2]).toBe('USD,expense,too-large,950.00,too-large');
  });
});

describe('encodeTrendCsv', () => {
  const trend: TrendBlock = {
    currency: USD,
    points: [
      { bucket: { from: day('2026-03-01'), to: day('2026-03-31') }, totals: totals() },
      {
        bucket: { from: day('2026-04-01'), to: day('2026-04-30') },
        totals: totals({ income: TOO_LARGE }),
      },
    ],
  };
  const csv = (mode: 'income-expense' | 'net' | 'tax') =>
    lines(encodeTrendCsv([trend], { mode, info: currencyInfoFor }));

  it('writes income and expense for Income & expenses', () => {
    expect(csv('income-expense').slice(0, 3)).toEqual([
      'bucket_from,bucket_to,currency,income,expense',
      '2026-03-01,2026-03-31,USD,1000.00,1234.50',
      '2026-04-01,2026-04-30,USD,too-large,1234.50',
    ]);
  });
  it('writes net for Net only', () => {
    expect(csv('net').slice(0, 2)).toEqual([
      'bucket_from,bucket_to,currency,net',
      '2026-03-01,2026-03-31,USD,-234.50',
    ]);
  });
  it('writes the three tax columns for Tax', () => {
    expect(csv('tax').slice(0, 2)).toEqual([
      'bucket_from,bucket_to,currency,tax_collected,tax_paid,net_tax',
      '2026-03-01,2026-03-31,USD,130.00,160.50,-30.50',
    ]);
  });
  it('writes only the header for no block', () => {
    expect(lines(encodeTrendCsv([], { mode: 'net', info: currencyInfoFor }))[0]).toBe(
      'bucket_from,bucket_to,currency,net',
    );
  });
});
