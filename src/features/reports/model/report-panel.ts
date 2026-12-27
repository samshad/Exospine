import {
  type Account,
  type Book,
  BUSINESS_BOOK_TEXT,
  chosenAccountCurrencies,
  compareCurrencyCodes,
  type CurrencyCode,
  HOME_BOOK_TEXT,
  hasBusinessBook,
  isActiveBook,
  type ReportBookPick,
  type ReportFilter,
  singleBusinessBook,
} from '@/domain';
import { ARCHIVED_BADGE_TEXT } from '@/shared/lib/common-texts';
import { toggled } from '@/shared/lib/list-sets';

import {
  ALL_BOOKS_TEXT,
  noAccountUsesText,
  SUBTITLE_ALL_TEXT,
  SUBTITLE_NO_BOOK_TEXT,
  SUBTITLE_NO_TAX_TEXT,
  SUBTITLE_PLAIN_TEXT,
} from './custom-report-texts';

/** The "All books" row stands for an empty pick list; it is never stored. */
export const ALL_BOOKS_CHOICE = 'all-books';
export type BookChoice = ReportBookPick | typeof ALL_BOOKS_CHOICE;

export interface BookOption {
  readonly value: BookChoice;
  readonly label: string;
  readonly group?: string;
}

/** Story 34: a Book section only exists while some Business Book does, active or archived. */
export const hasBookSection = (books: readonly Book[]): boolean => hasBusinessBook(books);

/** The panel's subtitle, naming only the groups shown (story 6). */
export function panelSubtitle(taxOn: boolean, bookSection: boolean): string {
  if (taxOn) return bookSection ? SUBTITLE_ALL_TEXT : SUBTITLE_NO_BOOK_TEXT;
  return bookSection ? SUBTITLE_NO_TAX_TEXT : SUBTITLE_PLAIN_TEXT;
}

/**
 * The Book rows: "All books", Home, then one Business Book by its own name, or "Business" and each
 * active Business Book (archived ones last, under "Archived"). Empty with no Business Book.
 */
export function bookOptions(books: readonly Book[]): BookOption[] {
  if (!hasBookSection(books)) return [];
  const business = books
    .filter((book) => book.kind === 'business')
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const only = singleBusinessBook(books);
  const named = (book: Book, group?: string): BookOption =>
    group === undefined
      ? { value: book.id, label: book.name }
      : { value: book.id, label: book.name, group };
  const head: BookOption[] = [
    { value: ALL_BOOKS_CHOICE, label: ALL_BOOKS_TEXT },
    { value: 'home', label: HOME_BOOK_TEXT },
  ];
  if (only !== null) return [...head, named(only)];
  return [
    ...head,
    { value: 'business', label: BUSINESS_BOOK_TEXT },
    ...business.filter((book) => isActiveBook(book)).map((book) => named(book)),
    ...business
      .filter((book) => !isActiveBook(book))
      .map((book) => named(book, ARCHIVED_BADGE_TEXT)),
  ];
}

/**
 * The picks as the rows and chips show them: with one Business Book, "business" and its id are one
 * row, named by the Book (story 32).
 */
export function normalisedPicks(
  picks: readonly ReportBookPick[],
  books: readonly Book[],
): readonly ReportBookPick[] {
  const only = singleBusinessBook(books);
  if (only === null) return picks;
  return [...new Set(picks.map((pick) => (pick === 'business' ? only.id : pick)))];
}

/** The rows ticked: "All books" while the list is empty. */
export function tickedBooks(
  picks: readonly ReportBookPick[],
  books: readonly Book[],
): readonly BookChoice[] {
  return picks.length === 0 ? [ALL_BOOKS_CHOICE] : normalisedPicks(picks, books);
}

/** The picks after a tap: "All books" clears the list; unticking the last pick is "All books". */
export function withBookToggled(
  picks: readonly ReportBookPick[],
  books: readonly Book[],
  choice: BookChoice,
): readonly ReportBookPick[] {
  if (choice === ALL_BOOKS_CHOICE) return [];
  return toggled(normalisedPicks(picks, books), choice);
}

export interface CurrencyOption {
  readonly value: CurrencyCode;
  readonly label: string;
  readonly disabled?: boolean;
  readonly note?: string;
}

/**
 * Every currency in use, A to Z, plus any chosen one no Entry uses now (so it can be unticked). With
 * Accounts chosen, one none of them uses is greyed with its reason (stories 41, 42; D21, D23).
 */
export function currencyOptions(
  inUse: readonly CurrencyCode[],
  filter: Pick<ReportFilter, 'accountIds' | 'currencies'>,
  accounts: readonly Account[],
): CurrencyOption[] {
  const codes = [...new Set([...inUse, ...filter.currencies])].sort(compareCurrencyCodes);
  const used = chosenAccountCurrencies(filter.accountIds, accounts);
  return codes.map((code) =>
    used !== null && !used.has(code)
      ? { value: code, label: code, disabled: true, note: noAccountUsesText(code) }
      : { value: code, label: code },
  );
}
