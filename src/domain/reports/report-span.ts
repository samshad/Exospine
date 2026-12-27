import type { CivilDate } from '../dates/civil-date';
import { periodOf, quarterOf, type Period } from '../dates/period';

/** A calendar size a report groups by: Month, Quarter or Year. */
export type CalendarSize = 'month' | 'quarter' | 'year';

/** The calendar month, quarter or year holding `date`. */
export const calendarSpanOf = (size: CalendarSize, date: CivilDate): Period =>
  size === 'quarter' ? quarterOf(date) : periodOf(size, date);

/** The first day of the span, or `date` itself when the span leaves years 0000 to 9999. */
export const spanStart = (span: Period, date: CivilDate): CivilDate => span.from ?? date;
