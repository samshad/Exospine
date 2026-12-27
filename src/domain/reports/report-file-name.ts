import { HOME_BOOK_ID, type Book } from '../books/book';
import type { BookScope } from '../books/book-scope';
import type { CivilDate } from '../dates/civil-date';
import { periodOf, quarterKey, type Period } from '../dates/period';
import type { CategoryKind } from '../entries/entry-facts';
import type { CurrencyCode } from '../money/currency-code';
import type { ReportPeriod } from '../dates/rolling-period';
import type { TaxBookPick } from '../tax/tax-return';
import type { ReportBookPick } from './report-filter';
import type { ReportViewSettings } from './report-state';

const NAME_MAX = 40;
const STEM_MAX = 120;

/** The first `max` code points of `text`, never splitting a surrogate pair. */
const cutCodePoints = (text: string, max: number): string =>
  Array.from(text).slice(0, max).join('');

/**
 * A name as a file-name part: lower case; accents dropped on Latin letters only (other scripts keep
 * their marks); letters, marks and digits kept; runs of anything else become `-`; cut at 40
 * code points; `item` when empty.
 */
export function fileNamePart(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  const cut = cutCodePoints(slug, NAME_MAX).replace(/-+$/, '');
  return cut === '' ? 'item' : cut;
}

/**
 * `2026-03`, `2026-Q3`, `2026`, `all-time`, or `2026-03-25_to_2026-04-24` for a Week, Cycle or
 * Custom range.
 */
export function periodFilePart(period: Period): string {
  switch (period.kind) {
    case 'month':
      return period.from.slice(0, 7);
    case 'year':
      return period.from.slice(0, 4);
    case 'all-time':
      return 'all-time';
    case 'quarter':
      return quarterKey(period.from);
    case 'cycle':
    case 'custom':
    case 'week':
      return `${period.from}_to_${period.to}`;
  }
}

/**
 * `all-books`, `home`, `business`, one Book's name, or `all-except-<name>`; for a Custom Report's
 * picks, each pick written the same way and joined with `+` in the given order (`all-books` for none).
 */
export function bookFilePart(
  scope: BookScope | readonly ReportBookPick[],
  books: readonly Book[],
): string {
  if ('length' in scope) {
    if (scope.length === 0) return 'all-books';
    return scope
      .map((pick) => {
        if (pick === 'home' || pick === 'business') return pick;
        const book = books.find((b) => b.id === pick);
        return book === undefined ? 'deleted-book' : fileNamePart(book.name);
      })
      .join('+');
  }
  if (scope.kind === 'all') return 'all-books';
  const named = fileNamePart(books.find((b) => b.id === scope.bookId)?.name ?? '');
  if (scope.kind === 'one') return scope.bookId === HOME_BOOK_ID ? 'home' : named;
  return scope.bookId === HOME_BOOK_ID ? 'business' : `all-except-${named}`;
}

/** The whole stem cut at 120 code points (no trailing `-` or `_`), then `.csv`. */
export function safeFileName(stem: string): string {
  return `${cutCodePoints(stem, STEM_MAX).replace(/[-_]+$/, '')}.csv`;
}

/** The Monthly Ledger file: by Book scope, or for one Account (no Book part). */
export function ledgerFileName(
  month: CivilDate,
  owner: { scope: BookScope; books: readonly Book[] } | { accountName: string },
): string {
  const part =
    'accountName' in owner
      ? fileNamePart(owner.accountName)
      : bookFilePart(owner.scope, owner.books);
  return safeFileName(`Monthly-Ledger_${periodFilePart(periodOf('month', month))}_${part}`);
}

/** A stem as a file name, ending `_filtered` when the file holds less than its name says. */
const filterableFileName = (stem: string, filtered: boolean): string =>
  safeFileName(filtered ? `${stem}_filtered` : stem);

/** The Summary file; `_filtered` when chips narrow it. */
export function summaryFileName(
  period: Period,
  scope: BookScope,
  books: readonly Book[],
  filtered: boolean,
): string {
  const stem = `Summary_${periodFilePart(period)}_${bookFilePart(scope, books)}`;
  return filterableFileName(stem, filtered);
}

/** The Tax Report's two files; `_filtered` when extra filters narrow them. */
export function taxReportFileName(
  kind: 'figures' | 'entries',
  period: Period,
  pick: TaxBookPick,
  books: readonly Book[],
  filtered: boolean,
): string {
  const report = kind === 'figures' ? 'Tax-Report' : 'Tax-Report-Entries';
  const picks = pick === 'all' ? [] : [pick];
  const stem = `${report}_${periodFilePart(period)}_${bookFilePart(picks, books)}`;
  return filterableFileName(stem, filtered);
}

/** The Account Year file. */
export function accountYearFileName(accountName: string, year: number): string {
  return safeFileName(`Account-Year-Ledger-${fileNamePart(accountName)}_${String(year)}`);
}

/** The two sides of a Compare view, resolved: two periods, or two Book picks. */
export type CompareFileSides =
  | { readonly kind: 'periods'; readonly a: Period; readonly b: Period }
  | { readonly kind: 'books'; readonly a: ReportBookPick; readonly b: ReportBookPick };

/** Each Compare side as a file-name part (the parts of `A-vs-B`, and the CSV's `a_` and `b_` headers). */
export function compareFileParts(
  compare: CompareFileSides,
  bookList: readonly Book[],
): { readonly a: string; readonly b: string } {
  if (compare.kind === 'periods') {
    return { a: periodFilePart(compare.a), b: periodFilePart(compare.b) };
  }
  return { a: bookFilePart([compare.a], bookList), b: bookFilePart([compare.b], bookList) };
}

/**
 * The Custom Report file: `Custom-Report[_<name>]_<period>_<books>_<view>.csv`, the period as the
 * dates it resolved to (`period` is the choice itself; the file names the dates it gave, so a
 * rolling choice and the same dates picked by hand share a name). A Compare writes `A-vs-B` in its
 * own part: the period part for Period vs period, the books part for Book vs Book.
 */
export function customReportFileName(input: {
  readonly name: string | null;
  readonly period: ReportPeriod;
  readonly resolved: Period;
  readonly books: readonly ReportBookPick[];
  readonly bookList: readonly Book[];
  readonly view: ReportViewSettings['view'];
  readonly compare?: CompareFileSides;
}): string {
  const name = input.name ? `_${fileNamePart(input.name)}` : '';
  let period = periodFilePart(input.resolved);
  let books = bookFilePart(input.books, input.bookList);
  if (input.compare !== undefined) {
    const { a, b } = compareFileParts(input.compare, input.bookList);
    if (input.compare.kind === 'periods') period = `${a}-vs-${b}`;
    else books = `${a}-vs-${b}`;
  }
  return safeFileName(`Custom-Report${name}_${period}_${books}_${input.view}`);
}

/** The Category report file; the currency only when one is picked. */
export function categoryReportFileName(
  kind: CategoryKind,
  month: CivilDate,
  scope: BookScope,
  books: readonly Book[],
  currency: CurrencyCode | null,
): string {
  const label = kind === 'income' ? 'Income' : 'Spending';
  const period = periodFilePart(periodOf('month', month));
  const stem = `Category-Report-${label}_${period}_${bookFilePart(scope, books)}`;
  return safeFileName(currency === null ? stem : `${stem}_${currency}`);
}
