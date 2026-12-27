import { civilDate, customPeriod, type CivilDate, type ReportPeriod } from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  reportFromSearch,
  reportPeriodFromParam,
  reportPeriodParam,
  reportQuery,
} from '../hooks/report-param';

const day = (y: number, m: number, d: number): CivilDate => {
  const made = civilDate(y, m, d);
  if (!made.ok) throw new Error('bad date');
  return made.value;
};
const ctx = { cycleStartDay: 1, today: day(2026, 12, 15) };
const none = { search: '', minAmount: '', maxAmount: '', rateText: '' };

describe('the report address codec', () => {
  const custom = customPeriod(day(2026, 1, 1), day(2026, 12, 15));
  if (custom === null) throw new Error('bad range');
  const made = custom;
  const cases: [string, ReportPeriod][] = [
    ['rp-last-quarter', { kind: 'rolling', preset: 'last-quarter' }],
    ['rp-this-cycle', { kind: 'rolling', preset: 'this-cycle' }],
    ['2026-11', { kind: 'fixed', period: periodOf('month') }],
    ['2026-Q3', { kind: 'fixed', period: periodOf('quarter') }],
    ['week-2026-12-14', { kind: 'fixed', period: periodOf('week') }],
    ['cycle-2026-12-01', { kind: 'fixed', period: periodOf('cycle') }],
    ['ytd-2026-01-01_2026-12-15', { kind: 'fixed', period: made, ytd: true }],
    ['2026-01-01_2026-12-15', { kind: 'fixed', period: made }],
  ];

  function periodOf(kind: 'month' | 'quarter' | 'week' | 'cycle') {
    const text = {
      month: '2026-11',
      quarter: '2026-Q3',
      week: 'week-2026-12-14',
      cycle: 'cycle-2026-12-01',
    };
    const read = reportPeriodFromParam(text[kind], ctx);
    if (read?.kind !== 'fixed') throw new Error('no period');
    return read.period;
  }

  it.each(cases)('round trips %s', (param, value) => {
    expect(reportPeriodFromParam(param, ctx)).toEqual(value);
    expect(reportPeriodParam(value)).toBe(param);
  });

  it('round trips a fixed Year, Today, a stepped Today and all time', () => {
    const year = reportPeriodFromParam('2026', ctx);
    if (year?.kind !== 'fixed') throw new Error('no year');
    expect(year.period.kind).toBe('year');
    expect(reportPeriodParam(year)).toBe('2026');
    expect(reportPeriodParam({ kind: 'rolling', preset: 'today' })).toBe('rp-today');
    expect(reportPeriodFromParam('rp-today', ctx)).toEqual({ kind: 'rolling', preset: 'today' });
    const stepped = customPeriod(day(2026, 12, 14), day(2026, 12, 14));
    if (stepped === null) throw new Error('bad range');
    const steppedValue: ReportPeriod = { kind: 'fixed', period: stepped };
    expect(reportPeriodParam(steppedValue)).toBe('2026-12-14_2026-12-14');
    expect(reportPeriodFromParam('2026-12-14_2026-12-14', ctx)).toEqual(steppedValue);
    const all = reportPeriodFromParam('all', ctx);
    if (all?.kind !== 'fixed') throw new Error('no all time');
    expect(all.period.kind).toBe('all-time');
    expect(reportPeriodParam(all)).toBe('all');
  });

  it('falls back safely on a bad or reversed ytd range', () => {
    expect(reportPeriodFromParam('ytd-2026-13-01_2026-12-15', ctx)).toBeNull();
    expect(reportPeriodFromParam('ytd-2026-12-15_2026-01-01', ctx)).toBeNull();
    expect(reportPeriodFromParam('ytd-2026-01-01', ctx)).toBeNull();
  });

  it('never writes bare cycle, even for the Cycle holding today', () => {
    const current = periodOf('cycle');
    expect(reportPeriodParam({ kind: 'fixed', period: current })).toBe('cycle-2026-12-01');
    expect(reportPeriodFromParam('cycle', ctx)).toBeNull();
    expect(reportPeriodFromParam('rp-nonsense', ctx)).toBeNull();
    expect(reportPeriodFromParam(null, ctx)).toBeNull();
  });

  it('reads every key back and takes search, bounds and the rate text from the session', () => {
    const query = reportQuery(
      {
        period: { kind: 'rolling', preset: 'this-month' },
        books: ['home', 'business', 'shop' as never],
        accountIds: ['a1' as never],
        side: 'income',
        categoryIds: ['c1' as never],
        notTheseCategories: true,
        subcategoryIds: ['s1' as never],
        noSubcategory: true,
        tax: { kind: 'rate', rateText: '13' },
        currencies: ['CAD' as never],
        search: 'milk',
        minAmount: '5',
        maxAmount: '9',
      },
      'list',
    );
    const text = new URLSearchParams(query.flatMap(([k, v]) => (v === null ? [] : [[k, v]])));
    expect([...text.keys()]).toEqual([
      'period',
      'books',
      'accounts',
      'categories',
      'subs',
      'not',
      'nosub',
      'side',
      'tax',
      'currencies',
      'view',
    ]);
    expect(text.get('tax')).toBe('rate');
    for (const typed of ['milk', '13', '5', '9']) expect([...text.values()]).not.toContain(typed);
    const read = reportFromSearch(
      `?${text.toString()}`,
      { search: 'milk', minAmount: '5', maxAmount: '9', rateText: '13' },
      ctx,
    );
    expect(read).toMatchObject({
      books: ['home', 'business', 'shop'],
      accountIds: ['a1'],
      side: 'income',
      categoryIds: ['c1'],
      notTheseCategories: true,
      subcategoryIds: ['s1'],
      noSubcategory: true,
      tax: { kind: 'rate', rateText: '13' },
      currencies: ['CAD'],
      search: 'milk',
      minAmount: '5',
      maxAmount: '9',
    });
    expect(reportFromSearch('', none, ctx)).toBeNull();
  });
});
