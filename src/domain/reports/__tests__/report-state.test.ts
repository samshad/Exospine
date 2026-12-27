import { describe, expect, it } from 'vitest';

import {
  COMPARE_KINDS,
  parseReportViewSettings,
  SHOW_BY,
  TREND_MODES,
  CUSTOM_REPORT_STATE_VERSION,
  customReportStateJson,
  DEFAULT_VIEW_SETTINGS,
  EMPTY_REPORT_FILTER,
  parseAccountId,
  parseBookId,
  parseCategoryId,
  parseCurrencyCode,
  parseCustomReportState,
  parseCustomReportStateText,
  type CustomReportState,
} from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';
import { must } from '../../entries/__tests__/transfer-fixtures';

const full: CustomReportState = {
  version: CUSTOM_REPORT_STATE_VERSION,
  filter: {
    period: {
      kind: 'fixed',
      period: { kind: 'custom', from: day('2026-01-01'), to: day('2026-12-31') },
      ytd: true,
    },
    books: ['home', 'business', must(parseBookId('studio'))],
    accountIds: [must(parseAccountId('a1'))],
    side: 'income',
    categoryIds: [must(parseCategoryId('food'))],
    notTheseCategories: true,
    subcategoryIds: [must(parseCategoryId('coffee'))],
    noSubcategory: true,
    tax: { kind: 'rate', rateText: '13' },
    currencies: [must(parseCurrencyCode('USD'))],
    search: 'milk',
    minAmount: '5',
    maxAmount: '50,00',
  },
  view: {
    ...DEFAULT_VIEW_SETTINGS,
    view: 'compare',
    thenBy: 'month',
    periodA: { kind: 'rolling', preset: 'last-month' },
    bookA: 'home',
  },
};

const roundTrip = (s: CustomReportState) =>
  parseCustomReportState(JSON.parse(customReportStateJson(s)));

type Part = 'filter' | 'view';

/** The saved JSON with one field of its filter or view changed; undefined removes it. */
function broken(part: Part, key: string, value: unknown): unknown {
  const json = JSON.parse(customReportStateJson(full)) as Record<string, Record<string, unknown>>;
  // JSON drops an undefined value, which is how a field is removed.
  const changed: unknown = { ...json, [part]: { ...json[part], [key]: value } };
  return JSON.parse(JSON.stringify(changed));
}

describe('DEFAULT_VIEW_SETTINGS', () => {
  it('opens on the List with the plain defaults', () => {
    expect(DEFAULT_VIEW_SETTINGS).toEqual({
      view: 'list',
      groupBy: 'main-category',
      thenBy: 'none',
      compareKind: 'periods',
      periodA: null,
      periodB: null,
      bookA: null,
      bookB: null,
      trendMode: 'income-expense',
      showBy: 'auto',
    });
  });
});

describe('parseCustomReportStateText', () => {
  it('reads good text back to the state', () => {
    expect(parseCustomReportStateText(customReportStateJson(full))).toEqual(full);
  });

  it('gives null for text that does not parse, no text and a bad state', () => {
    expect(parseCustomReportStateText('{not json')).toBeNull();
    expect(parseCustomReportStateText(null)).toBeNull();
    expect(parseCustomReportStateText(undefined)).toBeNull();
    expect(parseCustomReportStateText('{"version":2}')).toBeNull();
  });
});

describe('parseCustomReportState', () => {
  it('round-trips a full report, keeping both category flags and the YTD marker', () => {
    expect(roundTrip(full)).toEqual(full);
    expect(roundTrip(full)?.filter.notTheseCategories).toBe(true);
    expect(roundTrip(full)?.filter.noSubcategory).toBe(true);
  });

  it('round-trips a new report', () => {
    const fresh: CustomReportState = {
      version: 1,
      filter: EMPTY_REPORT_FILTER,
      view: DEFAULT_VIEW_SETTINGS,
    };
    expect(roundTrip(fresh)).toEqual(fresh);
  });

  it('round-trips All time', () => {
    const state: CustomReportState = {
      ...full,
      filter: {
        ...full.filter,
        period: { kind: 'fixed', period: { kind: 'all-time', from: null, to: null } },
      },
    };
    expect(roundTrip(state)).toEqual(state);
  });

  it('reads nothing from a wrong version or a non-object', () => {
    const json: unknown = JSON.parse(customReportStateJson(full));
    expect(parseCustomReportState({ ...(json as object), version: 2 })).toBeNull();
    for (const raw of [null, 'x', 7, [], undefined]) expect(parseCustomReportState(raw)).toBeNull();
  });

  it('gives null for each bad field', () => {
    const cases: [Part, string, unknown][] = [
      ['filter', 'period', { kind: 'rolling', preset: 'next-week' }],
      ['filter', 'period', { kind: 'weird' }],
      ['filter', 'books', ['home', 5]],
      ['filter', 'books', 'home'],
      ['filter', 'accountIds', ['']],
      ['filter', 'side', 'both'],
      ['filter', 'categoryIds', [3]],
      ['filter', 'notTheseCategories', 'yes'],
      ['filter', 'noSubcategory', undefined],
      ['filter', 'tax', { kind: 'rate' }],
      ['filter', 'tax', { kind: 'some' }],
      ['filter', 'currencies', ['U']],
      ['filter', 'search', null],
      ['filter', 'minAmount', 5],
      ['filter', 'maxAmount', undefined],
      ['view', 'view', 'pie'],
      ['view', 'groupBy', 'colour'],
      ['view', 'thenBy', 'colour'],
      ['view', 'compareKind', 'both'],
      ['view', 'periodA', { kind: 'rolling', preset: 'zzz' }],
      ['view', 'bookB', 7],
      ['view', 'trendMode', 'gross'],
      ['view', 'showBy', 'hour'],
    ];
    for (const [part, key, value] of cases) {
      expect(parseCustomReportState(broken(part, key, value)), `${part}.${key}`).toBeNull();
    }
  });

  it('refuses a ytd marker that is not true, a from after to, and All time with dates', () => {
    const year = { kind: 'year', from: '2026-01-01', to: '2026-12-31' };
    const backwards = { kind: 'custom', from: '2026-05-02', to: '2026-05-01' };
    for (const period of [
      { kind: 'fixed', period: year, ytd: false },
      { kind: 'fixed', period: backwards },
      { kind: 'fixed', period: { kind: 'all-time', from: '2026-01-01', to: null } },
    ]) {
      expect(parseCustomReportState(broken('filter', 'period', period))).toBeNull();
    }
  });

  it('keeps ytd only on a fixed Custom range and drops it from any other span', () => {
    const read = (period: object) =>
      parseCustomReportState(broken('filter', 'period', period))?.filter.period;
    const custom = { kind: 'custom', from: '2026-01-01', to: '2026-03-04' };
    const year = { kind: 'year', from: '2026-01-01', to: '2026-12-31' };
    expect(read({ kind: 'fixed', period: custom, ytd: true })).toEqual({
      kind: 'fixed',
      period: custom,
      ytd: true,
    });
    expect(read({ kind: 'fixed', period: year, ytd: true })).toEqual({
      kind: 'fixed',
      period: year,
    });
  });

  it('reads a Week, Month, Quarter or Year only in its own span; a Cycle or Custom range any', () => {
    const fixed = (kind: string, from: string, to: string) => ({
      kind: 'fixed',
      period: { kind, from, to },
    });
    const parsed = (period: object) => parseCustomReportState(broken('filter', 'period', period));
    for (const good of [
      fixed('week', '2026-12-16', '2026-12-22'),
      fixed('month', '2026-02-01', '2026-02-28'),
      fixed('quarter', '2026-07-01', '2026-09-30'),
      fixed('year', '2026-01-01', '2026-12-31'),
      fixed('cycle', '2026-01-15', '2026-02-14'),
      fixed('custom', '2026-03-03', '2026-05-09'),
    ]) {
      expect(parsed(good)?.filter.period, JSON.stringify(good)).toEqual(good);
    }
    for (const bad of [
      fixed('week', '2026-12-16', '2026-12-23'),
      fixed('month', '2026-02-01', '2026-03-31'),
      fixed('month', '2026-02-02', '2026-02-28'),
      fixed('quarter', '2026-07-01', '2026-08-31'),
      fixed('quarter', '2026-08-01', '2026-10-31'),
      fixed('year', '2026-01-01', '2026-06-30'),
    ]) {
      expect(parsed(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe('parseReportViewSettings', () => {
  it('reads good settings and the exported arrays', () => {
    expect(parseReportViewSettings(full.view)).toEqual(full.view);
    expect(COMPARE_KINDS).toEqual(['periods', 'books']);
    expect(TREND_MODES).toEqual(['income-expense', 'net', 'tax']);
    expect(SHOW_BY).toEqual(['auto', 'day', 'week', 'month', 'quarter', 'year']);
  });

  it('gives null for bad or missing settings', () => {
    expect(parseReportViewSettings(null)).toBeNull();
    expect(parseReportViewSettings([])).toBeNull();
    expect(parseReportViewSettings({ ...full.view, view: 'chart' })).toBeNull();
    expect(parseReportViewSettings({ ...full.view, showBy: 'hour' })).toBeNull();
    expect(parseReportViewSettings({ ...full.view, bookA: 7 })).toBeNull();
  });
});
