import { addMonths } from './add-months';
import { civilDate, civilDateParts, daysBetween, type CivilDate } from './civil-date';
import { ALL_TIME_TEXT, formatPeriodLabel } from './date-display';
import { dayStep } from './date-steps';
import {
  ALL_TIME,
  customPeriod,
  cycleOf,
  isCurrentOrLater,
  periodOf,
  quarterOf,
  shiftPeriod,
  weekOf,
  type Period,
} from './period';

/** The named periods that move with the calendar, in menu order. */
export const ROLLING_PRESETS = [
  'today',
  'this-week',
  'this-month',
  'last-month',
  'this-quarter',
  'last-quarter',
  'this-year',
  'last-year',
  'year-to-date',
  'this-cycle',
  'all-time',
] as const;

export type RollingPreset = (typeof ROLLING_PRESETS)[number];

/**
 * A report's period: a preset that moves with the calendar, or a fixed span. `ytd` marks a range
 * reached by stepping from Year to date, which keeps stepping by one calendar year.
 */
export type ReportPeriod =
  | { readonly kind: 'rolling'; readonly preset: RollingPreset }
  | { readonly kind: 'fixed'; readonly period: Period; readonly ytd?: true };

/** What resolving or stepping needs from the device: `weekStart` comes from the caller. */
export interface ReportPeriodContext {
  readonly today: CivilDate;
  /** 0 for Sunday to 6 for Saturday. */
  readonly weekStart: number;
  readonly cycleStartDay: number;
}

const PRESET_LABELS: Record<RollingPreset, string> = {
  today: 'Today',
  'this-week': 'This week',
  'this-month': 'This month',
  'last-month': 'Last month',
  'this-quarter': 'This quarter',
  'last-quarter': 'Last quarter',
  'this-year': 'This year',
  'last-year': 'Last year',
  'year-to-date': 'Year to date',
  'this-cycle': 'This cycle',
  'all-time': ALL_TIME_TEXT,
};

function yearStart(today: CivilDate): CivilDate {
  const first = civilDate(civilDateParts(today).year, 1, 1);
  return first.ok ? first.value : today;
}

/** The calendar period a preset names today. */
function resolvePreset(preset: RollingPreset, ctx: ReportPeriodContext): Period {
  const { today, weekStart, cycleStartDay } = ctx;
  switch (preset) {
    case 'today':
      return customPeriod(today, today) ?? ALL_TIME;
    case 'this-week':
      return weekOf(today, weekStart);
    case 'this-month':
      return periodOf('month', today);
    case 'last-month':
      return shiftPeriod(periodOf('month', today), -1, cycleStartDay);
    case 'this-quarter':
      return quarterOf(today);
    case 'last-quarter':
      return shiftPeriod(quarterOf(today), -1, cycleStartDay);
    case 'this-year':
      return periodOf('year', today);
    case 'last-year':
      return shiftPeriod(periodOf('year', today), -1, cycleStartDay);
    case 'year-to-date':
      return customPeriod(yearStart(today), today) ?? ALL_TIME;
    case 'this-cycle':
      return cycleOf(today, cycleStartDay);
    case 'all-time':
      return ALL_TIME;
  }
}

/** The calendar period a report period covers right now. */
export function resolveReportPeriod(value: ReportPeriod, ctx: ReportPeriodContext): Period {
  return value.kind === 'fixed' ? value.period : resolvePreset(value.preset, ctx);
}

/** False for All time, rolling or fixed: it has no previous or next. */
export function canStepReportPeriod(value: ReportPeriod): boolean {
  return value.kind === 'rolling' ? value.preset !== 'all-time' : value.period.kind !== 'all-time';
}

function fixed(period: Period, ytd?: true): ReportPeriod {
  return ytd === true ? { kind: 'fixed', period, ytd } : { kind: 'fixed', period };
}

/** Year to date, or a range reached by stepping from it. */
function isYearToDate(value: ReportPeriod): boolean {
  return value.kind === 'rolling' ? value.preset === 'year-to-date' : value.ytd === true;
}

/**
 * True when the "next" arrow may be used: Year to date stops in the year of `today`, any other
 * period once it reaches `today`.
 */
export function canGoNextReportPeriod(value: ReportPeriod, ctx: ReportPeriodContext): boolean {
  if (!canStepReportPeriod(value)) return false;
  const period = resolveReportPeriod(value, ctx);
  if (isYearToDate(value) && period.from !== null) {
    return civilDateParts(period.from).year < civilDateParts(ctx.today).year;
  }
  return !isCurrentOrLater(period, ctx.today);
}

/** On a Feb 29, a Feb 28 end in a leap year becomes Feb 29; any other end stays. */
function leapDayEnd(to: CivilDate, today: CivilDate): CivilDate {
  const end = civilDateParts(to);
  const now = civilDateParts(today);
  if (now.month !== 2 || now.day !== 29 || end.month !== 2 || end.day !== 28) return to;
  const leapDay = civilDate(end.year, 2, 29);
  return leapDay.ok ? leapDay.value : to;
}

/**
 * A range one calendar year earlier or later, both ends (Feb 29 becomes Feb 28, or stays). In the
 * year of `today` it ends at `today` at the latest.
 */
function stepYear(period: Period, step: -1 | 1, today: CivilDate): ReportPeriod | null {
  if (period.from === null) return null;
  const from = addMonths(period.from, step * 12);
  const to = leapDayEnd(addMonths(period.to, step * 12), today);
  const ahead = to > today && civilDateParts(to).year === civilDateParts(today).year;
  const moved = customPeriod(from, ahead ? today : to);
  return moved === null || from === period.from ? null : fixed(moved, true);
}

/** A range moved by its own length in days; null past year 0000 or 9999. */
function stepLength(period: Period, step: -1 | 1): ReportPeriod | null {
  if (period.from === null) return null;
  const length = daysBetween(period.from, period.to) + 1;
  const from = dayStep(period.from, step * length);
  const to = dayStep(period.to, step * length);
  const moved = from === null || to === null ? null : customPeriod(from, to);
  return moved === null ? null : fixed(moved);
}

/**
 * The previous (-1) or next (+1) period, always `fixed`. A week, month, quarter, year or Cycle
 * moves by its own length, a Custom range or Today by its days, Year to date by one calendar
 * year (keeping `ytd`). All time and a step past the supported years stay put.
 */
export function stepReportPeriod(
  value: ReportPeriod,
  step: -1 | 1,
  ctx: ReportPeriodContext,
): ReportPeriod {
  if (!canStepReportPeriod(value)) return value;
  const period = resolveReportPeriod(value, ctx);
  if (isYearToDate(value)) return stepYear(period, step, ctx.today) ?? fixed(period, true);
  if (period.kind === 'custom') return stepLength(period, step) ?? fixed(period);
  return fixed(shiftPeriod(period, step, ctx.cycleStartDay));
}

/** 'rolling' for a preset that moves with the calendar, 'fixed' for a span. */
export function savedPeriodKind(value: ReportPeriod): 'rolling' | 'fixed' {
  return value.kind;
}

/** A preset's own name. */
export function rollingPresetLabel(preset: RollingPreset): string {
  return PRESET_LABELS[preset];
}

/** A rolling period shows its preset name; a fixed one names itself ('Q2 2026', 'Nov 2026'). */
export function reportPeriodLabel(value: ReportPeriod): string {
  return value.kind === 'rolling' ? PRESET_LABELS[value.preset] : formatPeriodLabel(value.period);
}
