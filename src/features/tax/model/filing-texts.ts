/** The words of the filing section of the Tax Report and of its dialog. */
import {
  type Book,
  type BookId,
  type CivilDate,
  filingPeriodName,
  formatCivilDate,
  taxBookIds,
  type TaxFiling,
} from '@/domain';

type Dates = Pick<TaxFiling, 'periodStart' | 'periodEnd'>;

export const filedOnText = (filedOn: CivilDate) => `Filed on ${formatCivilDate(filedOn)}`;
export const alreadyFiledText = (dates: Dates) => `${filingPeriodName(dates)} is already filed`;
export const readyToFileText = (dates: Dates) => `Already filed ${filingPeriodName(dates)}?`;

export const RECORDED_TEXT = 'You recorded this return as filed.';
export const COVERED_TEXT = 'The filings below cover all of it.';
export const AFTER_SENDING_TEXT = 'After you send your return, record the date here.';
export const NOT_BEGUN_TEXT = 'You can mark this period as filed once it begins.';

export const CHOOSE_BOOK_TEXT = 'Choose a business Book to mark this period as filed.';
export const CLEAR_FILTERS_TEXT = 'Clear filters to mark this period as filed.';

/** The words of the button and of the dialog's title. */
export const markFiledText = (dates: Dates) => `Mark ${filingPeriodName(dates)} as Filed`;

/** `bookId` is null for a filing of every business Book. */
const bookWords = (bookId: BookId | null, books: readonly Book[]) =>
  books.find((book) => book.id === bookId)?.name ?? 'all business Books';

/** The "Covers:" line; null with one business Book in total, archived ones counted. */
export const coversText = (bookId: BookId | null, books: readonly Book[]) =>
  taxBookIds('business', books).length > 1 ? `Covers: ${bookWords(bookId, books)}` : null;

export const OTHER_FILINGS_TEXT = 'Other filings in this period';
export const EDIT_FILING_TEXT = 'Edit Filing';
export const UNMARK_TEXT = 'Unmark';
export const UNMARKED_TEXT = 'Filing unmarked.';
export const unmarkFailedText = (error: string) => `Could not unmark filing: ${error}`;

export const editFilingTitle = (dates: Dates) => `${EDIT_FILING_TEXT} (${filingPeriodName(dates)})`;

const periodAndBook = (filing: TaxFiling, books: readonly Book[]) =>
  `${filingPeriodName(filing)}, ${bookWords(filing.bookId, books)}`;

/**
 * The accessible name of a filing's button: a list can hold two of each. `mark` is that of
 * `filingMark`.
 */
export const filingActionName = (
  words: string,
  filing: TaxFiling,
  books: readonly Book[],
  mark: string | null,
) => [words, periodAndBook(filing, books), ...(mark === null ? [] : [mark])].join(', ');

/**
 * What tells a filing from the others shown: the date it was filed and, when that date is shared,
 * its place among them. Null when nothing shown could be taken for it. The filings of exactly the
 * period (`own`) are all twins, as two Devices can each file it; another filing has twins of its
 * own period and Book.
 */
export function filingMark(
  filing: TaxFiling,
  { own, others }: { readonly own: readonly TaxFiling[]; readonly others: readonly TaxFiling[] },
  books: readonly Book[],
): string | null {
  const name = periodAndBook(filing, books);
  const twins = own.some((one) => one.id === filing.id)
    ? own
    : others.filter((one) => periodAndBook(one, books) === name);
  if (twins.length < 2) return null;
  const sameDay = twins.filter((one) => one.filedOn === filing.filedOn);
  const text = filedOnText(filing.filedOn);
  if (sameDay.length < 2) return text;
  const place = sameDay.findIndex((one) => one.id === filing.id) + 1;
  return `${text}, ${String(place)} of ${String(sameDay.length)}`;
}
export const FILING_DATE_LABEL = 'Filing date';
export const FILING_NOTE_LABEL = 'Confirmation number or note (optional)';
export const MARK_FILED_LABEL = 'Mark Filed';

export const filingDateRefusedText = (firstDay: CivilDate) =>
  `Pick a date from ${formatCivilDate(firstDay)} to today.`;
export const ALREADY_MARKED_TEXT = 'This period is already marked as filed.';
export const saveFailedText = (error: string) => `Could not save filing: ${error}`;
export const BOOK_GONE_TEXT = saveFailedText('its book was deleted.');
export const BOOK_ARCHIVED_TEXT = saveFailedText('its book is archived.');
export const FILING_GONE_TEXT = saveFailedText(
  'it was unmarked. You can restore it in Recently Deleted.',
);

export const INCOME_PRE_TAX_TEXT = 'Income (pre-tax)';
/** `now` is null when the amount has not changed, or cannot be compared. */
export const filedAmountText = (label: string, filed: string, now: string | null) =>
  now === null ? `${label}: filed ${filed}` : `${label}: filed ${filed}, now ${now}`;
export const keptWithFilingText = (netTax: string) => `Kept with this filing: Net tax ${netTax}`;
export const FIGURES_TOO_LARGE_TEXT = 'These figures are too large to keep.';
export const keepTodayText = (netTax: string) => `Keep today's figures: net tax ${netTax}`;
