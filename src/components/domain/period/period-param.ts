import {
  civilDate,
  civilDateParts,
  customPeriod,
  cycleOf,
  isWithin,
  parseCivilDate,
  periodOf,
  quarterKey,
  quarterOf,
  weekdayOf,
  weekOf,
  type CivilDate,
  type Period,
} from '@/domain';

const PERIOD_PATTERN = /^(\d{4})(?:-(\d{2}))?$/;
const CYCLE_PATTERN = /^cycle-(\d{4}-\d{2}-\d{2})$/;
const QUARTER_PATTERN = /^(\d{4})-Q([1-4])$/;
const WEEK_PATTERN = /^week-(\d{4}-\d{2}-\d{2})$/;
const CUSTOM_PATTERN = /^(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/;

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

/**
 * The `period` value for the address: `all`, `YYYY`, `YYYY-Qn`, `YYYY-MM`, `week-YYYY-MM-DD` (the
 * week's first day), `cycle-YYYY-MM-DD` (the Cycle's first day), `YYYY-MM-DD_YYYY-MM-DD`, or bare
 * `cycle` for the Cycle holding `today`, which follows today (#77).
 */
export function periodParam(period: Period, today: CivilDate): string {
  if (period.kind === 'all-time') return 'all';
  if (period.kind === 'custom') return `${period.from}_${period.to}`;
  if (period.kind === 'week') return `week-${period.from}`;
  if (period.kind === 'quarter') {
    return quarterKey(period.from);
  }
  if (period.kind === 'cycle') {
    const holdsToday = isWithin(today, period.from, period.to);
    return holdsToday ? 'cycle' : `cycle-${period.from}`;
  }
  const { year, month } = civilDateParts(period.from);
  return period.kind === 'year' ? pad(year, 4) : `${pad(year, 4)}-${pad(month, 2)}`;
}

function cycleFromParam(
  param: string,
  cycleStartDay: number,
  today: CivilDate,
): Period | null | undefined {
  if (param === 'cycle') return cycleOf(today, cycleStartDay);
  const text = CYCLE_PATTERN.exec(param)?.[1];
  if (text === undefined) return undefined;
  const date = parseCivilDate(text);
  return date.ok ? cycleOf(date.value, cycleStartDay) : null;
}

function customFromParam(param: string): Period | null | undefined {
  const [, fromText = '', toText = ''] = CUSTOM_PATTERN.exec(param) ?? [];
  if (fromText === '') return undefined;
  const from = parseCivilDate(fromText);
  const to = parseCivilDate(toText);
  return from.ok && to.ok ? customPeriod(from.value, to.value) : null;
}

function quarterOrWeekFromParam(param: string): Period | null | undefined {
  const quarter = QUARTER_PATTERN.exec(param);
  if (quarter !== null) {
    const first = civilDate(Number(quarter[1]), Number(quarter[2]) * 3 - 2, 1);
    return first.ok ? quarterOf(first.value) : null;
  }
  const text = WEEK_PATTERN.exec(param)?.[1];
  if (text === undefined) return undefined;
  const from = parseCivilDate(text);
  if (!from.ok) return null;
  const week = weekOf(from.value, weekdayOf(from.value));
  return week.kind === 'week' ? week : null;
}

/** The period an address value names, or null when it names none (then the page follows today). */
export function periodFromParam(
  param: string | null,
  cycleStartDay: number,
  today: CivilDate,
): Period | null {
  if (param === 'all') return periodOf('all-time', today);
  if (param === null) return null;
  const range =
    cycleFromParam(param, cycleStartDay, today) ??
    customFromParam(param) ??
    quarterOrWeekFromParam(param);
  if (range !== undefined) return range === null || range.kind === 'all-time' ? null : range;
  const match = PERIOD_PATTERN.exec(param);
  if (match === null) return null;
  const [, year = '', month] = match;
  const first = civilDate(Number(year), month === undefined ? 1 : Number(month), 1);
  if (!first.ok) return null;
  const period = periodOf(month === undefined ? 'year' : 'month', first.value);
  return period.kind === 'all-time' ? null : period;
}
