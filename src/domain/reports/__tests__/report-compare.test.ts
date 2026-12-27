import { describe, expect, it } from 'vitest';

import {
  ALL_TIME,
  compareBlocks,
  compareDefaults,
  compareKindShown,
  DEFAULT_VIEW_SETTINGS,
  parseBookId,
  quarterOf,
  resolveReportPeriod,
  sameCompareBooks,
  swappedBooks,
  swappedPeriods,
  TOO_LARGE,
  type Book,
  type ReportPeriod,
  type ReportPeriodContext,
  type ReportTotals,
} from '../..';
import { day, EUR, USD } from '../../__tests__/standard-entry-fixtures';
import { must } from '../../entries/__tests__/transfer-fixtures';

const ctx: ReportPeriodContext = { today: day('2026-12-21'), weekStart: 1, cycleStartDay: 1 };
const book = (id: string, over: Partial<Book> = {}): Book => ({
  id: must(parseBookId(id)),
  name: id,
  kind: 'business',
  colour: null,
  icon: null,
  sortOrder: 0,
  isDefault: false,
  isArchived: false,
  ...over,
});
const rolling = (preset: 'this-month'): ReportPeriod => ({ kind: 'rolling', preset });
const defaults = (over: Partial<typeof DEFAULT_VIEW_SETTINGS>, filter: ReportPeriod) =>
  compareDefaults({ ...DEFAULT_VIEW_SETTINGS, ...over }, filter, ctx);
const bounds = (p: ReportPeriod) => {
  const r = resolveReportPeriod(p, ctx);
  return [r.from, r.to];
};

describe('compareDefaults', () => {
  it('compares This month with Last month, keeping the labels rolling', () => {
    expect(defaults({}, rolling('this-month'))).toMatchObject({
      periodA: { kind: 'rolling', preset: 'this-month' },
      periodB: { kind: 'rolling', preset: 'last-month' },
      bookA: 'business',
      bookB: 'home',
    });
    expect(defaults({}, { kind: 'rolling', preset: 'this-quarter' }).periodB).toEqual({
      kind: 'rolling',
      preset: 'last-quarter',
    });
    expect(defaults({}, { kind: 'rolling', preset: 'this-year' }).periodB).toEqual({
      kind: 'rolling',
      preset: 'last-year',
    });
  });

  it('steps a fixed quarter back one quarter', () => {
    const q2: ReportPeriod = { kind: 'fixed', period: quarterOf(day('2026-05-10')) };
    const shown = defaults({}, q2);
    expect(shown.periodA).toEqual(q2);
    expect(bounds(shown.periodB)).toEqual([day('2026-01-01'), day('2026-03-31')]);
  });

  it('gives Year to date the same span a year earlier', () => {
    const shown = defaults({}, { kind: 'rolling', preset: 'year-to-date' });
    expect(bounds(shown.periodB)).toEqual([day('2025-01-01'), day('2025-12-21')]);
  });

  it('starts All time at This month against Last month', () => {
    expect(defaults({}, { kind: 'rolling', preset: 'all-time' })).toMatchObject({
      periodA: rolling('this-month'),
      periodB: { kind: 'rolling', preset: 'last-month' },
    });
    expect(defaults({}, { kind: 'fixed', period: ALL_TIME }).periodA).toEqual(
      rolling('this-month'),
    );
    expect(
      defaults({ periodA: { kind: 'rolling', preset: 'all-time' } }, rolling('this-month')).periodB,
    ).toEqual({ kind: 'rolling', preset: 'last-month' });
  });

  it('keeps a stored side', () => {
    const stored: ReportPeriod = { kind: 'rolling', preset: 'last-year' };
    const shown = defaults(
      { periodA: stored, periodB: stored, bookA: 'home', bookB: 'business' },
      rolling('this-month'),
    );
    expect(shown).toEqual({ periodA: stored, periodB: stored, bookA: 'home', bookB: 'business' });
  });
});

describe('compareKindShown', () => {
  const view = { ...DEFAULT_VIEW_SETTINGS, compareKind: 'books' as const };
  it('shows Periods with no Business Book, keeping the stored kind', () => {
    expect(compareKindShown(view, [])).toBe('periods');
    expect(view.compareKind).toBe('books');
  });
  it('keeps the kind with an archived or several Business Books', () => {
    expect(compareKindShown(view, [book('a', { isArchived: true })])).toBe('books');
    expect(compareKindShown(view, [book('a'), book('b')])).toBe('books');
  });
});

describe('sameCompareBooks', () => {
  it('treats Business and the one Business Book as the same', () => {
    const one = [book('shop')];
    expect(sameCompareBooks('business', must(parseBookId('shop')), one)).toBe(true);
    expect(sameCompareBooks('business', 'home', one)).toBe(false);
    expect(sameCompareBooks('home', 'home', one)).toBe(true);
    expect(sameCompareBooks('business', must(parseBookId('shop')), [book('shop'), book('b')])).toBe(
      false,
    );
  });
});

const totals = (currency: ReportTotals['currency'], over: Partial<ReportTotals>): ReportTotals => ({
  currency,
  income: 0,
  expense: 0,
  net: 0,
  taxCollected: 0,
  taxPaid: 0,
  netTax: 0,
  ...over,
});

describe('compareBlocks', () => {
  it('gives A, B and A minus B per line, with the tax lines only while Tax is on', () => {
    const a = [totals(USD, { income: 1000, expense: 400, net: 600, taxPaid: 40, netTax: -40 })];
    const b = [totals(USD, { income: 700, expense: 900, net: -200 })];
    const [off] = compareBlocks(a, b, false);
    expect(off?.lines.map((l) => l.line)).toEqual(['income', 'expense', 'net']);
    expect(off?.lines[1]).toEqual({ line: 'expense', a: 400, b: 900, difference: -500 });
    expect(off?.lines[2]?.difference).toBe(800);
    const [on] = compareBlocks(a, b, true);
    expect(on?.lines.map((l) => l.line)).toEqual([
      'income',
      'expense',
      'net',
      'tax-collected',
      'tax-paid',
      'net-tax',
    ]);
    expect(on?.lines[4]).toEqual({ line: 'tax-paid', a: 40, b: 0, difference: 40 });
  });

  it('reads a currency missing on one side as zero, A to Z, never mixed', () => {
    const blocks = compareBlocks(
      [totals(USD, { income: 5 })],
      [totals(EUR, { expense: 3 })],
      false,
    );
    expect(blocks.map((b) => b.currency)).toEqual([EUR, USD]);
    expect(blocks[0]?.lines[1]).toEqual({ line: 'expense', a: 0, b: 3, difference: -3 });
    expect(blocks[1]?.lines[0]).toEqual({ line: 'income', a: 5, b: 0, difference: 5 });
  });

  it('keeps too large too large', () => {
    const [block] = compareBlocks(
      [totals(USD, { income: TOO_LARGE })],
      [totals(USD, { income: 5 })],
      false,
    );
    expect(block?.lines[0]?.difference).toBe(TOO_LARGE);
  });
});

describe('swaps', () => {
  const shown = defaults({}, rolling('this-month'));
  it('stores the shown B as A and A as B for periods and for Books', () => {
    const view = { ...DEFAULT_VIEW_SETTINGS, compareKind: 'books' as const };
    expect(swappedPeriods(view, shown)).toMatchObject({
      periodA: shown.periodB,
      periodB: shown.periodA,
      compareKind: 'books',
    });
    expect(swappedBooks(view, shown)).toMatchObject({ bookA: 'home', bookB: 'business' });
  });
});
