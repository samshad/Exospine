/** What the filings say about a Tax Period, for the Books a return is about. */
import type { Book, BookId } from '../books/book';
import { addDays, compareCivilDates, type CivilDate } from '../dates/civil-date';
import type { DateRange, Period } from '../dates/period';
import { countedBooks } from './books-in-period';
import { compareTaxFilings } from './filed-return-texts';
import { filingCoversBook, type TaxFiling } from './tax-filing';
import { filingBookOf, sameReturnBooks } from './tax-filing-draft';
import { returnBooks, taxBookIds, taxLabelOf, type TaxBookPick } from './tax-return';

export type TaxPeriodStatus = 'filed' | 'partly-filed' | 'none';

const touches = (filing: TaxFiling, { from, to }: DateRange): boolean =>
  compareCivilDates(filing.periodStart, to) <= 0 && compareCivilDates(filing.periodEnd, from) >= 0;

const byId = (a: TaxFiling, b: TaxFiling): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Whether the filings together hold every day of the range, with no gap between them. */
function holdEveryDay(filings: readonly TaxFiling[], { from, to }: DateRange): boolean {
  let open: CivilDate = from; // the first day not yet held
  const byStart = [...filings].sort((a, b) => compareCivilDates(a.periodStart, b.periodStart));
  for (const { periodStart, periodEnd } of byStart) {
    if (compareCivilDates(periodStart, open) > 0) return false;
    if (compareCivilDates(periodEnd, to) >= 0) return true;
    // A filing inside an earlier one must not move `open` back.
    if (compareCivilDates(periodEnd, open) >= 0) open = addDays(periodEnd, 1);
  }
  return false;
}

/**
 * Only the Books that count in the period are asked (`countedBooks`). A filing with a tax label
 * never makes a period filed, only partly filed. `taxedBooks` holds the Books with a Posted Entry
 * with tax on or before the period's last day, from a read that no filter narrows.
 */
export function taxPeriodStatus({
  period,
  pick,
  books,
  filings,
  taxedBooks,
}: {
  readonly period: Period;
  readonly pick: TaxBookPick;
  readonly books: readonly Book[];
  readonly filings: readonly TaxFiling[];
  readonly taxedBooks: readonly BookId[];
}): TaxPeriodStatus {
  if (period.from === null) return 'none';
  const inView = returnBooks(pick, books);
  const inPeriod = countedBooks({ period, inView, filings, taxed: taxedBooks });
  const perBook = inView.map((id) => ({
    id,
    touching: filings.filter((f) => touches(f, period) && filingCoversBook(f, id)),
  }));
  const counted = perBook.filter((b) => inPeriod.includes(b.id));
  const allFiled = counted.every((b) =>
    holdEveryDay(
      b.touching.filter((f) => taxLabelOf(f.taxLabel) === null),
      period,
    ),
  );
  if (counted.length > 0 && allFiled) return 'filed';
  return perBook.some((b) => b.touching.length > 0) ? 'partly-filed' : 'none';
}

/**
 * `own` holds the filings of exactly this period with no label, for the same return as the Book a
 * new one would be stored for, oldest first. `others` are all else that shares a day with it for a
 * Book of the pick.
 */
export function filingsInPeriod({
  period,
  pick,
  books,
  filings,
}: {
  readonly period: Period;
  readonly pick: TaxBookPick;
  readonly books: readonly Book[];
  readonly filings: readonly TaxFiling[];
}): { readonly own: readonly TaxFiling[]; readonly others: readonly TaxFiling[] } {
  if (pick === 'home' || period.from === null) return { own: [], others: [] };
  const ownBooks = sameReturnBooks(filingBookOf(pick, books), books);
  // There can be more than one, from a Backup or from two Devices. The id settles a tie, so that
  // every Device lists them in the same order.
  const own = filings
    .filter(
      (f) =>
        f.periodStart === period.from &&
        f.periodEnd === period.to &&
        taxLabelOf(f.taxLabel) === null &&
        ownBooks.includes(f.bookId),
    )
    .sort((a, b) => a.createdAt - b.createdAt || byId(a, b));
  const inView = taxBookIds(pick, books);
  const order = compareTaxFilings(books);
  const others = filings
    .filter(
      (f) => !own.includes(f) && touches(f, period) && inView.some((id) => filingCoversBook(f, id)),
    )
    .sort((a, b) => order(a, b) || byId(a, b));
  return { own, others };
}
