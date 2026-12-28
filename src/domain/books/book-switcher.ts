import { bySortOrder } from '../sort-order';
import { isActiveBook, HOME_BOOK_ID, type Book } from './book';
import type { BookScope } from './book-scope';

export interface BookChoice {
  readonly label: string;
  readonly scope: BookScope;
}

export const ALL_BUSINESS_BOOKS_LABEL = 'All business Books';

const ALL_EXCEPT_HOME: BookScope = { kind: 'all-except', bookId: HOME_BOOK_ID };

export const HOME_BOOK_TEXT = 'Home';
export const BUSINESS_BOOK_TEXT = 'Business';

/** The one active Business Book while no other Business Book exists, active or archived; else null. */
export function singleBusinessBook(books: readonly Book[]): Book | null {
  const business = books.filter((b) => b.kind === 'business');
  const [only] = business;
  return business.length === 1 && isActiveBook(only) ? (only ?? null) : null;
}

/** The switcher's choices below "All"; empty while no Business Book is active. */
export function businessChoices(books: readonly Book[]): BookChoice[] {
  const active = books.filter((b) => b.kind === 'business' && isActiveBook(b)).sort(bySortOrder);
  const only = singleBusinessBook(books);
  if (active.length === 0) return [];
  if (only !== null) return [{ label: only.name, scope: ALL_EXCEPT_HOME }];
  return [
    { label: ALL_BUSINESS_BOOKS_LABEL, scope: ALL_EXCEPT_HOME },
    ...active.map((b): BookChoice => ({ label: b.name, scope: { kind: 'one', bookId: b.id } })),
  ];
}

/** Whether a saved scope may still be shown; otherwise it falls back to All. */
export function isScopeOffered(scope: BookScope, books: readonly Book[]): boolean {
  if (scope.kind === 'all') return true;
  const choices = businessChoices(books);
  if (choices.length === 0) return false;
  if (scope.bookId === HOME_BOOK_ID) return true;
  return (
    scope.kind === 'one' &&
    choices.some((c) => c.scope.kind === 'one' && c.scope.bookId === scope.bookId)
  );
}

/** The switcher's segment label: All Books, Home, or the Business Book's name (else "Business"). */
export function scopeLabel(scope: BookScope, books: readonly Book[]): string {
  if (scope.kind === 'all') return 'All Books';
  if (scope.kind === 'one' && scope.bookId === HOME_BOOK_ID) return HOME_BOOK_TEXT;
  const choices = businessChoices(books);
  const [first] = choices;
  if (choices.length === 1 && first) return first.label;
  const picked =
    scope.kind === 'one'
      ? choices.find((c) => c.scope.kind === 'one' && c.scope.bookId === scope.bookId)
      : undefined;
  return picked?.label ?? BUSINESS_BOOK_TEXT;
}
