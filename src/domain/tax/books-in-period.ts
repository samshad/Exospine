/** When a business Book counts in a Tax Period, for its status and for the period opened on. */
import type { BookId } from '../books/book';
import { compareCivilDates, type CivilDate } from '../dates/civil-date';
import type { DateRange } from '../dates/period';
import { startOfMonth } from '../dates/start-of-month';
import type { TaxFiling } from './tax-filing';

/** A group of the tax read, which carries the month and not the day. */
interface TaxedMonth {
  readonly bookId: BookId;
  readonly month: CivilDate;
}

/**
 * The Books with tax on or before `to`. Without `endDays` it takes the months up to `to`, which is
 * exact when `to` ends a month. `endDays` holds the taxed groups from the first day of the month of
 * `to` up to `to`, and then stands for that month.
 */
export function taxedUpTo(
  groups: readonly TaxedMonth[],
  to: CivilDate,
  endDays?: readonly Pick<TaxedMonth, 'bookId'>[],
): readonly BookId[] {
  const lastMonth = startOfMonth(to);
  const before = groups.filter(
    (group) =>
      compareCivilDates(group.month, to) <= 0 &&
      (endDays === undefined || startOfMonth(group.month) !== lastMonth),
  );
  return [...new Set([...before, ...(endDays ?? [])].map((group) => group.bookId))];
}

/**
 * A Book counts from its first tax or the first day of the first filing that names it. When no Book
 * in view has either by the end of the period, a filing for all business Books makes each count.
 */
export function countedBooks({
  period,
  inView,
  filings,
  taxed,
}: {
  readonly period: DateRange;
  readonly inView: readonly BookId[];
  readonly filings: readonly TaxFiling[];
  /** The Books with tax on or before the period's last day. */
  readonly taxed: readonly BookId[];
}): readonly BookId[] {
  const begun = filings.filter((f) => compareCivilDates(f.periodStart, period.to) <= 0);
  const own = inView.filter((id) => taxed.includes(id) || begun.some((f) => f.bookId === id));
  if (own.length > 0) return own;
  return begun.some((f) => f.bookId === null) ? inView : [];
}
