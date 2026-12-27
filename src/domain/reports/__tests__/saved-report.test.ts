import { describe, expect, it } from 'vitest';

import {
  CUSTOM_REPORT_STATE_VERSION,
  type CustomReportState,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  hasTaxSettings,
  parseAccountId,
  parseBookId,
  parseCategoryId,
  parseCurrencyCode,
  parseCustomReportStateText,
  parseSavedReportId,
  customReportStateJson,
  type ReportFilter,
  sameReportState,
  SAVED_REPORTS_MAX,
  savedReportsFull,
  type SavedReport,
  savedReportNameProblem,
  utcMillis,
} from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';
import { must } from '../../entries/__tests__/transfer-fixtures';

const stateOf = (
  filter: Partial<ReportFilter> = {},
  view: Partial<CustomReportState['view']> = {},
): CustomReportState => ({
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: { ...EMPTY_REPORT_FILTER, ...filter },
  view: { ...DEFAULT_VIEW_SETTINGS, ...view },
});

const reportNamed = (id: string, name: string): SavedReport => ({
  id: must(parseSavedReportId(id)),
  name,
  state: stateOf(),
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
});

describe('savedReportNameProblem', () => {
  const reports = [reportNamed('r1', 'Q4 Clinic Expenses')];

  it('refuses an empty or spaces-only name', () => {
    expect(savedReportNameProblem('', reports, null)).toBe('blank');
    expect(savedReportNameProblem('   ', reports, null)).toBe('blank');
  });

  it('refuses a name in use, ignoring case and outer spaces', () => {
    expect(savedReportNameProblem('  q4 clinic EXPENSES ', reports, null)).toBe('name-taken');
  });

  it('allows the report its own name while editing it, and a free name', () => {
    expect(
      savedReportNameProblem('Q4 Clinic Expenses', reports, must(parseSavedReportId('r1'))),
    ).toBeNull();
    expect(savedReportNameProblem('Q1', reports, null)).toBeNull();
  });

  it('caps the list at 200', () => {
    expect(SAVED_REPORTS_MAX).toBe(200);
  });
});

describe('sameReportState', () => {
  const full: CustomReportState = stateOf(
    {
      period: {
        kind: 'fixed',
        period: { kind: 'custom', from: day('2026-01-01'), to: day('2026-12-31') },
        ytd: true,
      },
      books: ['home', must(parseBookId('studio'))],
      accountIds: [must(parseAccountId('a1')), must(parseAccountId('a2'))],
      side: 'expense',
      categoryIds: [must(parseCategoryId('food')), must(parseCategoryId('rent'))],
      notTheseCategories: true,
      subcategoryIds: [must(parseCategoryId('coffee'))],
      noSubcategory: true,
      tax: { kind: 'rate', rateText: '13,5' },
      currencies: [must(parseCurrencyCode('USD')), must(parseCurrencyCode('CAD'))],
      search: 'milk',
      minAmount: '5',
      maxAmount: '50,00',
    },
    { view: 'trend', thenBy: 'month', trendMode: 'net' },
  );

  it('is true for the same state taken through the address round trip (text)', () => {
    const fromRow = (state: CustomReportState): CustomReportState => {
      const read = parseCustomReportStateText(customReportStateJson(state));
      if (read === null) throw new Error('the state did not read');
      return read;
    };
    expect(sameReportState(full, fromRow(full))).toBe(true);
    const rolling = stateOf({ period: { kind: 'rolling', preset: 'last-month' } });
    expect(sameReportState(rolling, fromRow(rolling))).toBe(true);
  });

  it('compares id lists as sets', () => {
    const swapped = stateOf(
      {
        ...full.filter,
        accountIds: [...full.filter.accountIds].reverse(),
        currencies: [...full.filter.currencies].reverse(),
        books: [...full.filter.books].reverse(),
        categoryIds: [...full.filter.categoryIds].reverse(),
      },
      full.view,
    );
    expect(sameReportState(full, swapped)).toBe(true);
  });

  const COMMA = { thousands: '.', decimal: ',' };
  const DOT = { thousands: ',', decimal: '.' };

  it('the same bound in other marks is not an edit', () => {
    const typed = stateOf({ minAmount: '1.234,50', typedMarks: COMMA });
    expect(sameReportState(typed, stateOf({ minAmount: '1,234.50', typedMarks: DOT }))).toBe(true);
    expect(sameReportState(typed, stateOf({ minAmount: '1,234.50' }))).toBe(true);
    const stored = parseCustomReportStateText(customReportStateJson(typed));
    expect(stored).toEqual(typed);
  });

  it('a changed amount is', () => {
    const typed = stateOf({ minAmount: '50,00', typedMarks: COMMA });
    expect(sameReportState(typed, stateOf({ minAmount: '50,00', typedMarks: DOT }))).toBe(false);
    expect(sameReportState(typed, stateOf({ minAmount: '51.00', typedMarks: DOT }))).toBe(false);
  });

  it('the same tax rate in other marks is not an edit, another rate is', () => {
    const rate = (rateText: string, typedMarks?: typeof DOT) =>
      stateOf({ tax: { kind: 'rate', rateText }, ...(typedMarks && { typedMarks }) });
    expect(sameReportState(rate('7,5', COMMA), rate('7.5', DOT))).toBe(true);
    expect(sameReportState(rate('7,5', COMMA), rate('7.5'))).toBe(true);
    expect(sameReportState(rate('7,5', COMMA), rate('7.6', DOT))).toBe(false);
    // Never read as a rate, before the format change or after it.
    expect(sameReportState(rate('1/5', COMMA), rate('1,5', DOT))).toBe(true);
    expect(sameReportState(rate('1,5', COMMA), rate('1,5', DOT))).toBe(false);
  });

  it('two bounds without marks compare as typed', () => {
    const typed = stateOf({ minAmount: '50,00' });
    expect(sameReportState(typed, stateOf({ minAmount: '5000' }))).toBe(false);
    expect(sameReportState(typed, stateOf({ minAmount: '50,00' }))).toBe(true);
  });

  it('bad marks never refuse a report', () => {
    const raw = JSON.parse(customReportStateJson(stateOf({ minAmount: '5' }))) as {
      filter: Record<string, unknown>;
    };
    for (const typedMarks of [7, null, 'x', { decimal: '/', thousands: '' }]) {
      raw.filter.typedMarks = typedMarks;
      const read = parseCustomReportStateText(JSON.stringify(raw));
      expect(read).toEqual(stateOf({ minAmount: '5' }));
    }
  });

  it('sees a typed search, bounds, rate text and a view setting', () => {
    const base = stateOf();
    expect(sameReportState(base, stateOf({ search: 'a' }))).toBe(false);
    expect(sameReportState(base, stateOf({ minAmount: '1' }))).toBe(false);
    expect(sameReportState(base, stateOf({ tax: { kind: 'rate', rateText: '5' } }))).toBe(false);
    expect(sameReportState(base, stateOf({}, { groupBy: 'account' }))).toBe(false);
    expect(sameReportState(base, stateOf({ accountIds: [must(parseAccountId('a1'))] }))).toBe(
      false,
    );
  });
});

describe('hasTaxSettings', () => {
  it('is false for a report with no tax settings', () => {
    expect(hasTaxSettings(stateOf())).toBe(false);
  });

  it('is true for a tax filter that is not Any', () => {
    expect(hasTaxSettings(stateOf({ tax: { kind: 'with' } }))).toBe(true);
    expect(hasTaxSettings(stateOf({ tax: { kind: 'without' } }))).toBe(true);
  });

  it('is true when grouped (Group by or Then by) by Tax rate', () => {
    expect(hasTaxSettings(stateOf({}, { groupBy: 'tax-rate' }))).toBe(true);
    expect(hasTaxSettings(stateOf({}, { thenBy: 'tax-rate' }))).toBe(true);
  });

  it('is true when the Trend mode is Tax', () => {
    expect(hasTaxSettings(stateOf({}, { trendMode: 'tax' }))).toBe(true);
  });
});

describe('savedReportsFull', () => {
  it('is false below the cap and true at it', () => {
    expect(savedReportsFull(SAVED_REPORTS_MAX - 1)).toBe(false);
    expect(savedReportsFull(SAVED_REPORTS_MAX)).toBe(true);
  });
});
