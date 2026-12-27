import type { Book, BookId } from '../books/book';
import { addMonths } from '../dates/add-months';
import {
  addDays,
  civilDateParts,
  compareCivilDates,
  daysInMonth,
  isWithin,
  type CivilDate,
} from '../dates/civil-date';
import { monthsBetween } from '../dates/date-steps';
import { quarterOf, shiftPeriod, type DateRange, type Period } from '../dates/period';
import { countedBooks, taxedUpTo } from './books-in-period';
import { filingCoversBook, type TaxFiling } from './tax-filing';
import { taxPeriodOf } from './tax-period-name';
import { taxPeriodStatus } from './tax-period-status';
import { returnBooks, taxLabelOf, type TaxBookPick } from './tax-return';

/** The calendar quarter before today's: the last one that has ended. */
export function lastFinishedQuarter(today: CivilDate): Period {
  // A quarter step takes no Cycle start day; 1 is never read.
  return shiftPeriod(quarterOf(today), -1, 1);
}

/** As many whole months again, from the day after a range of whole months. */
function following({ from, to }: DateRange): Period {
  const start = addDays(to, 1);
  const months = monthsBetween(from, to) + 1;
  return taxPeriodOf(start, addDays(addMonths(start, months), -1));
}

/** The period after a filed one: as many whole months, or today's quarter after any other range. */
function periodAfter({ periodStart, periodEnd }: TaxFiling, today: CivilDate): Period {
  const end = civilDateParts(periodEnd);
  const wholeMonths =
    civilDateParts(periodStart).day === 1 && end.day === daysInMonth(end.year, end.month);
  if (!wholeMonths) return quarterOf(today);
  // The next one has not begun: stay on the filed period.
  if (compareCivilDates(periodEnd, today) >= 0) return taxPeriodOf(periodStart, periodEnd);
  return following({ from: periodStart, to: periodEnd });
}

/** The filing with no label that ends last; of two that end together, the shorter. */
function latestOf(filings: readonly TaxFiling[]): TaxFiling | undefined {
  return filings
    .filter((f) => taxLabelOf(f.taxLabel) === null)
    .sort(
      (a, b) =>
        compareCivilDates(b.periodEnd, a.periodEnd) ||
        compareCivilDates(b.periodStart, a.periodStart),
    )[0];
}

interface BookOpening {
  readonly period: Period;
  readonly bookId: BookId | null;
  readonly filed: boolean;
}

export interface TaxPeriodOpening extends BookOpening {
  /** True when the Books that count do not all have the same period and filed answer. */
  readonly differs: boolean;
}

/**
 * `period`, or the first one after it, at the same length, in which the Book counts. No step goes
 * to a period that begins after today; null when the Book counts in none.
 */
function firstCounted(
  period: Period,
  today: CivilDate,
  counts: (period: DateRange) => boolean,
): Period | null {
  let at = period;
  while (at.from !== null) {
    if (counts(at)) return at;
    at = following(at);
    if (at.from === null || compareCivilDates(at.from, today) > 0) return null;
  }
  return null;
}

/**
 * The Tax Period the report opens on when none is chosen (ADR 0045). Each Book that counts works
 * out its own; unfiled goes before filed, then the period that ends first, then Book order.
 * `taxed` holds the groups with tax of all time.
 */
export function openingTaxPeriod(input: {
  readonly filings: readonly TaxFiling[];
  readonly taxed: readonly { readonly bookId: BookId; readonly month: CivilDate }[];
  readonly pick: TaxBookPick;
  readonly books: readonly Book[];
  readonly today: CivilDate;
}): TaxPeriodOpening {
  const { filings, taxed, books, today } = input;
  const orderOf = (id: BookId) => books.find((book) => book.id === id)?.sortOrder ?? 0;
  const inView = returnBooks(input.pick, books);
  const lastQuarter = lastFinishedQuarter(today);
  const hadTaxLastQuarter = (id: BookId) =>
    lastQuarter.from !== null &&
    taxed.some((g) => g.bookId === id && isWithin(g.month, lastQuarter.from, lastQuarter.to));
  const perBook = inView.flatMap((id): (BookOpening & { bookId: BookId })[] => {
    const latest = latestOf(filings.filter((f) => filingCoversBook(f, id)));
    const next =
      latest !== undefined
        ? periodAfter(latest, today)
        : hadTaxLastQuarter(id)
          ? lastQuarter
          : quarterOf(today);
    const period = firstCounted(next, today, (at) =>
      countedBooks({ period: at, inView, filings, taxed: taxedUpTo(taxed, at.to) }).includes(id),
    );
    if (period === null) return [];
    const taxedBooks = period.to === null ? [] : taxedUpTo(taxed, period.to);
    const status = taxPeriodStatus({ period, pick: id, books, filings, taxedBooks });
    return [{ period, bookId: id, filed: status === 'filed' }];
  });
  const [first] = perBook.sort(
    (a, b) =>
      Number(a.filed) - Number(b.filed) ||
      compareCivilDates(a.period.to ?? today, b.period.to ?? today) ||
      orderOf(a.bookId) - orderOf(b.bookId),
  );
  if (first === undefined) {
    return { period: quarterOf(today), bookId: null, filed: false, differs: false };
  }
  const differs = perBook.some(
    ({ period, filed }) =>
      period.from !== first.period.from || period.to !== first.period.to || filed !== first.filed,
  );
  return { ...first, differs };
}
