/** Whether a Tax Filing may be saved, and whether the same return is already on record. */
import { isActiveBook, type Book, type BookId } from '../books/book';
import { compareCivilDates, isWithin, type CivilDate } from '../dates/civil-date';
import { NOTE_MAX } from '../entries/entry';
import type { TaxFiling, TaxFilingId } from './tax-filing';
import { taxBookIds, taxLabelOf, type TaxBookPick } from './tax-return';

export interface TaxFilingDraft {
  readonly periodStart: CivilDate;
  readonly periodEnd: CivilDate;
  readonly bookId: BookId | null;
  readonly filedOn: CivilDate | null;
  readonly note: string;
}

export type TaxFilingProblem = 'period' | 'filed-on' | 'note-too-long' | 'archived-book';

/** The note as it is saved: an empty or blank one is no note. */
export function filingNote(text: string): string | null {
  const note = text.trim();
  return note === '' ? null : note;
}

/** Empty when the draft may be saved. `today` is the day the caller froze when it opened. */
export function checkTaxFilingDraft(
  draft: TaxFilingDraft,
  { today, books, isNew }: { today: CivilDate; books: readonly Book[]; isNew: boolean },
): readonly TaxFilingProblem[] {
  const { periodStart, periodEnd, bookId, filedOn, note } = draft;
  const problems: TaxFilingProblem[] = [];
  if (compareCivilDates(periodStart, periodEnd) > 0) problems.push('period');
  if (filedOn === null || !isWithin(filedOn, periodStart, today)) problems.push('filed-on');
  if ((filingNote(note)?.length ?? 0) > NOTE_MAX) problems.push('note-too-long');
  // A Book that is gone is refused by the save, with its own words.
  if (isNew && books.some((book) => book.id === bookId && !isActiveBook(book))) {
    problems.push('archived-book');
  }
  return problems;
}

/** The one business Book there is, archived ones counted; null with none or several. */
function onlyBusinessBookId(books: readonly Book[]): BookId | null {
  const [only, ...rest] = taxBookIds('business', books);
  return only !== undefined && rest.length === 0 ? only : null;
}

/** The Book a filing is stored for; null for every business Book, as with only one in total. */
export function filingBookOf(
  pick: Exclude<TaxBookPick, 'home'>,
  books: readonly Book[],
): BookId | null {
  if (onlyBusinessBookId(books) !== null) return null;
  return pick === 'all' || pick === 'business' ? null : pick;
}

/**
 * The stored Books that mean the same return as `bookId`: with one business Book in total, archived
 * ones counted, that Book and "all business Books" are one.
 */
export function sameReturnBooks(
  bookId: BookId | null,
  books: readonly Book[],
): readonly (BookId | null)[] {
  const only = onlyBusinessBookId(books);
  if (only === null) return [bookId];
  return bookId === null || bookId === only ? [null, only] : [bookId];
}

/** Another filing of the same return: the same dates, label and Books. An overlap is not one. */
export function findSameFiling(
  filing: Pick<TaxFiling, 'id' | 'periodStart' | 'periodEnd' | 'bookId' | 'taxLabel'>,
  filings: readonly TaxFiling[],
  books: readonly Book[],
): TaxFiling | null {
  const bookIds = sameReturnBooks(filing.bookId, books);
  const label = taxLabelOf(filing.taxLabel);
  const same = filings.find(
    (other) =>
      other.id !== filing.id &&
      other.periodStart === filing.periodStart &&
      other.periodEnd === filing.periodEnd &&
      taxLabelOf(other.taxLabel) === label &&
      bookIds.includes(other.bookId),
  );
  return same ?? null;
}

/**
 * The id a new filing takes, so that the payments of an unmarked one fit it again: that of the
 * same return among `unmarked` (newest first), one with a payment before the newest. An id that a
 * `live` filing has is not taken. With none, its own.
 */
export function refiledFilingId(
  filing: TaxFiling,
  unmarked: readonly TaxFiling[],
  {
    live,
    paid,
  }: {
    readonly live: readonly Pick<TaxFiling, 'id'>[];
    readonly paid: Pick<ReadonlySet<TaxFilingId>, 'has'>;
  },
  books: readonly Book[],
): TaxFilingId {
  const taken = new Set(live.map(({ id }) => id));
  const old = unmarked.filter(
    (other) => !taken.has(other.id) && findSameFiling(filing, [other], books) !== null,
  );
  return (old.find((other) => paid.has(other.id)) ?? old[0] ?? filing).id;
}
