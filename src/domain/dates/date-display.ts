import { addDays, civilDateParts, type CivilDate, weekdayOf } from './civil-date';
import { MONTH_NAMES } from './month-names';
import { quarterNumber, type Period } from './period';

/** The weekday names, Sunday first, in the order of `weekdayOf`. */
export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** 'Dec' for any date in that month: the short month name, a chart axis label. */
export const formatShortMonth = (date: CivilDate): string => formatMonthName(date).slice(0, 3);

/** 'Dec 12': the short month and day, no year. */
export const monthDay = (date: CivilDate): string =>
  `${formatShortMonth(date)} ${String(civilDateParts(date).day)}`;

/** 'Dec 12, 2026'. Fixed English short month names; no Intl, no Date. */
export function formatCivilDate(date: CivilDate): string {
  return `${monthDay(date)}, ${String(civilDateParts(date).year)}`;
}

/** 'Today · Dec 12', 'Yesterday · Dec 11', otherwise 'Dec 10, 2026'. */
export function formatDayHeader(date: CivilDate, today: CivilDate): string {
  if (date === today) return `Today \u00b7 ${monthDay(date)}`;
  if (date === addDays(today, -1)) return `Yesterday \u00b7 ${monthDay(date)}`;
  return formatCivilDate(date);
}

/** 'Mar 25, 2026 – Apr 24, 2026': both ends as `formatCivilDate`; one day is named once. */
export function formatDateRange(from: CivilDate, to: CivilDate): string {
  if (from === to) return formatCivilDate(from);
  return `${formatCivilDate(from)} – ${formatCivilDate(to)}`;
}

/** The name of the All time period, in its label and its picker. */
export const ALL_TIME_TEXT = 'All time';

/**
 * 'Dec 2026' for a Month, 'Q2 2026' for a Quarter, '2026' for a Year, the range for a Week, Cycle
 * or Custom, else 'All time'.
 */
export function formatPeriodLabel(period: Period): string {
  if (period.kind === 'all-time') return ALL_TIME_TEXT;
  if (period.kind === 'cycle' || period.kind === 'custom' || period.kind === 'week') {
    return formatDateRange(period.from, period.to);
  }
  const { year } = civilDateParts(period.from);
  if (period.kind === 'quarter') return `Q${String(quarterNumber(period.from))} ${String(year)}`;
  return period.kind === 'year' ? String(year) : `${formatShortMonth(period.from)} ${String(year)}`;
}

/** 'December' for any date in that month. Fixed English; no Intl, no Date. */
export function formatMonthName(date: CivilDate): string {
  return MONTH_NAMES[civilDateParts(date).month - 1] ?? '';
}

/** 'December 2026': the month name and year, the Calendar's month label. Fixed English. */
export function formatMonthYear(date: CivilDate): string {
  return `${formatMonthName(date)} ${String(civilDateParts(date).year)}`;
}

/** 'Sunday, December 13, 2026'. Fixed English; no Intl, no Date. */
export function formatLongDate(date: CivilDate): string {
  const { year, day } = civilDateParts(date);
  return `${WEEKDAY_NAMES[weekdayOf(date)] ?? ''}, ${formatMonthName(date)} ${String(day)}, ${String(year)}`;
}
