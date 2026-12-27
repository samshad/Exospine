import { dayInMonth, lastDayOfMonth } from './add-months';
import {
  addDays,
  civilDate,
  civilDateParts,
  compareCivilDates,
  shiftMonth,
  type CivilDate,
  weekdayOf,
} from './civil-date';
import { dayStep } from './date-steps';

/** The kinds of period a person can pick. */
export type PeriodKind = 'month' | 'year' | 'all-time' | 'cycle' | 'custom' | 'week' | 'quarter';

/** The kinds `periodOf` builds from a date alone. */
export type CalendarPeriodKind = 'month' | 'year' | 'all-time';

/** A calendar range, both ends included. */
export interface DateRange {
  readonly from: CivilDate;
  readonly to: CivilDate;
}

/** A calendar range, both ends included; All time has no range (`from` and `to` are null). */
export type Period =
  | ({ readonly kind: 'month' | 'year' | 'cycle' | 'custom' | 'week' | 'quarter' } & DateRange)
  | { readonly kind: 'all-time'; readonly from: null; readonly to: null };

export const ALL_TIME: Period = { kind: 'all-time', from: null, to: null };

function first(year: number, month: number): CivilDate | null {
  const r = civilDate(year, month, 1);
  return r.ok ? r.value : null;
}

function build(kind: 'month' | 'year' | 'quarter', year: number, month: number): Period | null {
  const startMonth = kind === 'year' ? 1 : kind === 'quarter' ? month - ((month - 1) % 3) : month;
  const endMonth = kind === 'year' ? 12 : kind === 'quarter' ? startMonth + 2 : month;
  const from = first(year, startMonth);
  const to = lastDayOfMonth(year, endMonth);
  return from === null || to === null ? null : { kind, from, to };
}

/** 1 to 4: the calendar quarter of the year that `date` falls in. */
export function quarterNumber(date: CivilDate): number {
  return Math.ceil(civilDateParts(date).month / 3);
}

/** 'YYYY-Qn': the year and quarter of `date`, as an address and a file name write it. */
export function quarterKey(date: CivilDate): string {
  return `${date.slice(0, 4)}-Q${String(quarterNumber(date))}`;
}

/** The calendar quarter (Jan-Mar, Apr-Jun, Jul-Sep, Oct-Dec) that contains `date`. */
export function quarterOf(date: CivilDate): Period {
  const { year, month } = civilDateParts(date);
  return build('quarter', year, month) ?? ALL_TIME;
}

/**
 * The seven days holding `date`, starting on `weekStart` (0 for Sunday to 6 for Saturday). All
 * time when the week leaves years 0000 to 9999.
 */
export function weekOf(date: CivilDate, weekStart: number): Period {
  const from = dayStep(date, -((weekdayOf(date) - weekStart + 7) % 7));
  const to = from === null ? null : dayStep(from, 6);
  return from === null || to === null ? ALL_TIME : { kind: 'week', from, to };
}

/** The Month, Year or All time period that contains `date`. */
export function periodOf(kind: CalendarPeriodKind, date: CivilDate): Period {
  if (kind === 'all-time') return ALL_TIME;
  const { year, month } = civilDateParts(date);
  return build(kind, year, month) ?? ALL_TIME;
}

/**
 * The Cycle holding `date`: it starts on `startDay` of a month (the month's last day when the
 * month is shorter) and ends the day before the next month's start. All time when out of range.
 */
export function cycleOf(date: CivilDate, startDay: number): Period {
  const { year, month } = civilDateParts(date);
  const thisStart = dayInMonth(year, month, startDay);
  if (thisStart === null) return ALL_TIME;
  const onOrAfter = compareCivilDates(date, thisStart) >= 0;
  const before = shiftMonth(year, month, onOrAfter ? 0 : -1);
  const after = shiftMonth(year, month, onOrAfter ? 1 : 0);
  const from = dayInMonth(before.year, before.month, startDay);
  const nextStart = dayInMonth(after.year, after.month, startDay);
  if (from === null || nextStart === null) return ALL_TIME;
  return { kind: 'cycle', from, to: addDays(nextStart, -1) };
}

/** Any from-to range, both ends included; null when `from` is after `to`. */
export function customPeriod(from: CivilDate, to: CivilDate): Period | null {
  return compareCivilDates(from, to) > 0 ? null : { kind: 'custom', from, to };
}

/** True for the kinds with a previous and a next period: Week, Month, Quarter, Year and Cycle. */
export function isSteppablePeriodKind(kind: PeriodKind): boolean {
  return (
    kind === 'month' || kind === 'year' || kind === 'cycle' || kind === 'week' || kind === 'quarter'
  );
}

/**
 * One week, month, quarter, year or Cycle back (-1) or forward (+1); All time, a Custom range
 * and out-of-range steps stay put.
 */
export function shiftPeriod(period: Period, step: -1 | 1, cycleStartDay: number): Period {
  if (!isSteppablePeriodKind(period.kind) || period.from === null) return period;
  if (period.kind === 'week') {
    const from = dayStep(period.from, step * 7);
    const to = dayStep(period.to, step * 7);
    return from === null || to === null ? period : { kind: 'week', from, to };
  }
  if (period.kind === 'quarter') {
    const { year, month } = civilDateParts(period.from);
    const next = shiftMonth(year, month, step * 3);
    return build('quarter', next.year, next.month) ?? period;
  }
  if (period.kind === 'cycle') {
    const edge = step === 1 ? dayStep(period.to, 1) : dayStep(period.from, -1);
    const moved = edge === null ? ALL_TIME : cycleOf(edge, cycleStartDay);
    return moved.kind === 'all-time' ? period : moved;
  }
  const { year, month } = civilDateParts(period.from);
  if (period.kind === 'year') return build('year', year + step, 1) ?? period;
  const next = shiftMonth(year, month, step);
  return build('month', next.year, next.month) ?? period;
}

/** True when the period reaches `today` or later; the "next" arrow stops there. */
export function isCurrentOrLater(period: Period, today: CivilDate): boolean {
  return period.to === null || compareCivilDates(period.to, today) >= 0;
}
