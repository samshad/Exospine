import { describe, expect, it } from 'vitest';
import {
  canGoNextReportPeriod,
  canStepReportPeriod,
  customPeriod,
  type Period,
  periodOf,
  quarterOf,
  reportPeriodLabel,
  type ReportPeriod,
  type ReportPeriodContext,
  resolveReportPeriod,
  type RollingPreset,
  ROLLING_PRESETS,
  savedPeriodKind,
  stepReportPeriod,
  weekOf,
} from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';

// 2026-12-20 is a Sunday.
const SUNDAY: ReportPeriodContext = { today: day('2026-12-20'), weekStart: 0, cycleStartDay: 15 };
const MONDAY: ReportPeriodContext = { ...SUNDAY, weekStart: 1 };

const rolling = (preset: RollingPreset): ReportPeriod => ({ kind: 'rolling', preset });
const range = (from: string, to: string): Period => {
  const made = customPeriod(day(from), day(to));
  if (made === null) throw new Error('bad range');
  return made;
};
const fixedRange = (from: string, to: string): ReportPeriod => ({
  kind: 'fixed',
  period: range(from, to),
});
const bounds = (value: ReportPeriod, ctx = SUNDAY) => {
  const period = resolveReportPeriod(value, ctx);
  return [period.from, period.to];
};

describe('resolveReportPeriod', () => {
  it.each<[RollingPreset, string, string]>([
    ['today', '2026-12-20', '2026-12-20'],
    ['this-week', '2026-12-20', '2026-12-26'],
    ['this-month', '2026-12-01', '2026-12-31'],
    ['last-month', '2026-11-01', '2026-11-30'],
    ['this-quarter', '2026-10-01', '2026-12-31'],
    ['last-quarter', '2026-07-01', '2026-09-30'],
    ['this-year', '2026-01-01', '2026-12-31'],
    ['last-year', '2025-01-01', '2025-12-31'],
    ['year-to-date', '2026-01-01', '2026-12-20'],
    ['this-cycle', '2026-12-15', '2027-01-14'],
  ])('resolves %s with first day Sunday', (preset, from, to) => {
    expect(bounds(rolling(preset))).toEqual([from, to]);
  });
  it('resolves All time with no range', () => {
    expect(bounds(rolling('all-time'))).toEqual([null, null]);
  });
  it('starts This week on Monday when the first day is Monday', () => {
    expect(bounds(rolling('this-week'), MONDAY)).toEqual(['2026-12-14', '2026-12-20']);
  });
  it('resolves every preset the same on both first days except the week', () => {
    for (const preset of ROLLING_PRESETS.filter((p) => p !== 'this-week')) {
      expect(bounds(rolling(preset), MONDAY)).toEqual(bounds(rolling(preset)));
    }
  });
  it('returns a fixed period as it is', () => {
    const period = periodOf('month', day('2026-03-05'));
    expect(resolveReportPeriod({ kind: 'fixed', period }, SUNDAY)).toBe(period);
  });
});

describe('stepReportPeriod', () => {
  it('steps a week by 7 days and a quarter by 3 months, always fixed', () => {
    expect(stepReportPeriod(rolling('this-week'), -1, SUNDAY)).toEqual({
      kind: 'fixed',
      period: weekOf(day('2026-12-13'), 0),
    });
    expect(stepReportPeriod(rolling('last-quarter'), -1, SUNDAY)).toEqual({
      kind: 'fixed',
      period: quarterOf(day('2026-04-01')),
    });
  });
  it('steps a month, a year and a Cycle', () => {
    expect(stepReportPeriod(rolling('this-month'), -1, SUNDAY)).toEqual({
      kind: 'fixed',
      period: periodOf('month', day('2026-11-05')),
    });
    expect(bounds(stepReportPeriod(rolling('this-year'), 1, SUNDAY))).toEqual([
      '2027-01-01',
      '2027-12-31',
    ]);
    expect(bounds(stepReportPeriod(rolling('this-cycle'), -1, SUNDAY))).toEqual([
      '2026-11-15',
      '2026-12-14',
    ]);
  });
  it('steps Today one day', () => {
    expect(bounds(stepReportPeriod(rolling('today'), -1, SUNDAY))).toEqual([
      '2026-12-19',
      '2026-12-19',
    ]);
  });
  it('steps a Custom range by its own length: 1 day, 7 days and 400 days', () => {
    expect(bounds(stepReportPeriod(fixedRange('2026-05-10', '2026-05-10'), 1, SUNDAY))).toEqual([
      '2026-05-11',
      '2026-05-11',
    ]);
    expect(bounds(stepReportPeriod(fixedRange('2026-01-01', '2026-01-07'), -1, SUNDAY))).toEqual([
      '2025-12-25',
      '2025-12-31',
    ]);
    // 2026-01-01 to 2027-02-04 is 400 days.
    expect(bounds(stepReportPeriod(fixedRange('2026-01-01', '2027-02-04'), -1, SUNDAY))).toEqual([
      '2024-11-27',
      '2025-12-31',
    ]);
  });
  it('stays put when a Custom step leaves years 0000 to 9999', () => {
    const last = fixedRange('9999-12-25', '9999-12-31');
    expect(stepReportPeriod(last, 1, SUNDAY)).toEqual(last);
  });
  it('steps Year to date by one calendar year and keeps ytd', () => {
    const y25 = stepReportPeriod(rolling('year-to-date'), -1, SUNDAY);
    expect(y25).toEqual({ kind: 'fixed', period: range('2025-01-01', '2025-12-20'), ytd: true });
    const y24 = stepReportPeriod(y25, -1, SUNDAY);
    expect(y24).toEqual({ kind: 'fixed', period: range('2024-01-01', '2024-12-20'), ytd: true });
  });
  it('turns a Feb 29 end into Feb 28 stepping a ytd range', () => {
    const leap: ReportPeriod = {
      kind: 'fixed',
      period: range('2028-01-01', '2028-02-29'),
      ytd: true,
    };
    expect(bounds(stepReportPeriod(leap, -1, SUNDAY))).toEqual(['2027-01-01', '2027-02-28']);
  });
  it('steps a ytd range forward a year and stays put past year 0000', () => {
    const y24: ReportPeriod = {
      kind: 'fixed',
      period: range('2024-01-01', '2024-12-20'),
      ytd: true,
    };
    expect(stepReportPeriod(y24, 1, SUNDAY)).toEqual({
      kind: 'fixed',
      period: range('2025-01-01', '2025-12-20'),
      ytd: true,
    });
    const first: ReportPeriod = {
      kind: 'fixed',
      period: range('0000-01-01', '0000-03-01'),
      ytd: true,
    };
    expect(stepReportPeriod(first, -1, SUNDAY)).toEqual(first);
  });
  it('steps a Custom range from Jan 1 by its length when ytd is not set', () => {
    expect(bounds(stepReportPeriod(fixedRange('2026-01-01', '2026-12-20'), -1, SUNDAY))).toEqual([
      '2025-01-12',
      '2025-12-31',
    ]);
  });
  it('never steps All time', () => {
    expect(canStepReportPeriod(rolling('all-time'))).toBe(false);
    expect(stepReportPeriod(rolling('all-time'), -1, SUNDAY)).toEqual(rolling('all-time'));
    expect(canStepReportPeriod(rolling('today'))).toBe(true);
    expect(canStepReportPeriod({ kind: 'fixed', period: periodOf('all-time', SUNDAY.today) })).toBe(
      false,
    );
  });
});

describe('Year to date on Feb 29', () => {
  const LEAP: ReportPeriodContext = { ...SUNDAY, today: day('2028-02-29') };
  const step = (from: ReportPeriod, steps: readonly (-1 | 1)[], ctx = LEAP) =>
    bounds(
      steps.reduce((value, one) => stepReportPeriod(value, one, ctx), from),
      ctx,
    );

  it('comes back to Feb 29 after Previous and Next', () => {
    expect(step(rolling('year-to-date'), [-1])).toEqual(['2027-01-01', '2027-02-28']);
    expect(step(rolling('year-to-date'), [-1, 1])).toEqual(['2028-01-01', '2028-02-29']);
  });
  it('reaches Feb 29 of an earlier leap year', () => {
    expect(step(rolling('year-to-date'), [-1, -1, -1, -1])).toEqual(['2024-01-01', '2024-02-29']);
  });
  it('keeps a Feb 28 end on any other day', () => {
    const ctx: ReportPeriodContext = { ...SUNDAY, today: day('2028-02-28') };
    expect(step(rolling('year-to-date'), [-1, 1], ctx)).toEqual(['2028-01-01', '2028-02-28']);
  });
});

describe('Year to date left open over New Year', () => {
  const ctx: ReportPeriodContext = { ...SUNDAY, today: day('2027-01-05') };
  const next = (from: string, to: string) =>
    bounds(stepReportPeriod({ kind: 'fixed', period: range(from, to), ytd: true }, 1, ctx), ctx);

  it('ends at today when a step reaches the year of today', () => {
    expect(next('2026-01-01', '2026-12-20')).toEqual(['2027-01-01', '2027-01-05']);
  });
  it('keeps an end day before today, and any end in an earlier year', () => {
    expect(next('2026-01-01', '2026-01-03')).toEqual(['2027-01-01', '2027-01-03']);
    expect(next('2025-01-01', '2025-12-20')).toEqual(['2026-01-01', '2026-12-20']);
  });
});

describe('canGoNextReportPeriod', () => {
  const ytd = (from: string, to: string): ReportPeriod => ({
    kind: 'fixed',
    period: range(from, to),
    ytd: true,
  });

  it('stops a Year to date range in the year of today, also when its end is before today', () => {
    expect(canGoNextReportPeriod(rolling('year-to-date'), SUNDAY)).toBe(false);
    expect(canGoNextReportPeriod(ytd('2026-01-01', '2026-12-19'), SUNDAY)).toBe(false);
    expect(canGoNextReportPeriod(ytd('2025-01-01', '2025-12-20'), SUNDAY)).toBe(true);
  });
  it('lets any other period go on until it reaches today', () => {
    expect(canGoNextReportPeriod(rolling('this-month'), SUNDAY)).toBe(false);
    expect(canGoNextReportPeriod(rolling('last-month'), SUNDAY)).toBe(true);
    expect(canGoNextReportPeriod(fixedRange('2026-01-01', '2026-12-19'), SUNDAY)).toBe(true);
    expect(canGoNextReportPeriod(fixedRange('2026-01-01', '2026-12-20'), SUNDAY)).toBe(false);
  });
  it('has no Next for All time', () => {
    expect(canGoNextReportPeriod(rolling('all-time'), SUNDAY)).toBe(false);
  });
});

describe('labels', () => {
  it('shows a rolling period by its preset name', () => {
    expect(reportPeriodLabel(rolling('last-quarter'))).toBe('Last quarter');
    expect(reportPeriodLabel(rolling('year-to-date'))).toBe('Year to date');
  });
  it('names a stepped period by itself', () => {
    expect(reportPeriodLabel(stepReportPeriod(rolling('this-month'), -1, SUNDAY))).toBe('Nov 2026');
    expect(reportPeriodLabel(stepReportPeriod(rolling('this-quarter'), -1, SUNDAY))).toBe(
      'Q3 2026',
    );
    expect(reportPeriodLabel(stepReportPeriod(rolling('this-week'), -1, SUNDAY))).toBe(
      'Dec 13, 2026 – Dec 19, 2026',
    );
  });
  it('tells rolling from fixed', () => {
    expect(savedPeriodKind(rolling('this-week'))).toBe('rolling');
    expect(savedPeriodKind(stepReportPeriod(rolling('this-week'), -1, SUNDAY))).toBe('fixed');
  });
});
