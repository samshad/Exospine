import { civilDate, civilDateParts, daysInMonth, shiftMonth, type CivilDate } from './civil-date';

/** The last day of a month, or null when the year or month is out of range. */
export function lastDayOfMonth(year: number, month: number): CivilDate | null {
  const last = civilDate(year, month, daysInMonth(year, month));
  return last.ok ? last.value : null;
}

/** `day` of the month, or the month's last day when it is shorter; null when the year is out of range. */
export function dayInMonth(year: number, month: number, day: number): CivilDate | null {
  const last = lastDayOfMonth(year, month);
  if (last === null) return null;
  const target = civilDate(year, month, day);
  return target.ok ? target.value : last;
}

/** `date` moved by `n` months (negative goes back), snapping to the target month's last day. */
export function addMonths(date: CivilDate, n: number): CivilDate {
  const { year, month, day } = civilDateParts(date);
  const shifted = shiftMonth(year, month, n);
  return dayInMonth(shifted.year, shifted.month, day) ?? date;
}
