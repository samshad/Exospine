import { HOME_BOOK_ID, isActiveBook, type Book, type BookId } from '../books/book';
import {
  ALL_BOOKS_SCOPE,
  hasActiveBusinessBook,
  hasBusinessBook,
  type BookScope,
} from '../books/book-scope';
import { isScopeOffered } from '../books/book-switcher';
import { type CountableEntry, type EntryKind, TAXED_ENTRY_KINDS } from '../entries/entry-facts';
import { sideOf } from '../entries/refund';
import { reportBookIds } from '../reports/report-filter';

/** The Entry kinds a return counts. Loan Forgiveness takes a Side but is not on a return (ADR 0032). */
export const RETURN_ENTRY_KINDS = [
  'standard',
  'loan-payment',
] as const satisfies readonly EntryKind[];

export { TAXED_ENTRY_KINDS };

/** Whether an Entry is in a return's figures: Posted, one of `RETURN_ENTRY_KINDS`, with a Side. */
export function countsInReturnTotals(entry: CountableEntry): boolean {
  return (
    entry.status === 'posted' &&
    (RETURN_ENTRY_KINDS as readonly EntryKind[]).includes(entry.kind) &&
    sideOf(entry) !== null
  );
}

/** An empty stored label is no label. */
export const taxLabelOf = (label: string | null): string | null => (label === '' ? null : label);

/** The Books a Tax Report shows: All, Home, every Business Book or one Book. */
export type TaxBookPick = 'all' | 'home' | 'business' | BookId;

/**
 * The pick the top bar's scope opens the report with. With no active Business Book there is nothing
 * to choose: all business Books when archived ones exist, else Home.
 */
export function taxBookPick(scope: BookScope, books: readonly Book[]): TaxBookPick {
  if (!hasActiveBusinessBook(books)) return hasBusinessBook(books) ? 'business' : 'home';
  if (!isScopeOffered(scope, books) || scope.kind === 'all') return 'all';
  if (scope.kind === 'all-except') return 'business';
  return scope.bookId === HOME_BOOK_ID ? 'home' : scope.bookId;
}

/** The pick as a switcher scope. Never for an Entry read: `all-except` Home lets unknown Books in. */
export function taxBookScope(pick: TaxBookPick): BookScope {
  if (pick === 'all') return ALL_BOOKS_SCOPE;
  if (pick === 'business') return { kind: 'all-except', bookId: HOME_BOOK_ID };
  return { kind: 'one', bookId: pick === 'home' ? HOME_BOOK_ID : pick };
}

/** Whether a report may show this pick: offered by the switcher, or the only one when it has none. */
export function isTaxBookOffered(pick: TaxBookPick, books: readonly Book[]): boolean {
  return hasActiveBusinessBook(books)
    ? isScopeOffered(taxBookScope(pick), books)
    : pick === taxBookPick(ALL_BOOKS_SCOPE, books);
}

/** The Books whose Entries the pick holds. All is Home plus every Business Book, archived included. */
export function taxBookIds(pick: TaxBookPick, books: readonly Book[]): readonly BookId[] {
  return reportBookIds(pick === 'all' ? ['home', 'business'] : [pick], books) ?? [];
}

/** The Books a return is about: archived ones only when none is active; Home has no return. */
export function returnBooks(pick: TaxBookPick, books: readonly Book[]): readonly BookId[] {
  if (pick === 'home') return [];
  if (pick !== 'all' && pick !== 'business') return [pick];
  const business = books.filter((b) => b.kind === 'business');
  const active = business.filter(isActiveBook);
  return (active.length > 0 ? active : business).map((b) => b.id);
}
