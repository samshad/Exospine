import { bookOrHome, HOME_BOOK_ID, isActiveBook, type Book, type BookId } from './book';

export type BookScope =
  { kind: 'all' } | { kind: 'one'; bookId: BookId } | { kind: 'all-except'; bookId: BookId };

/** The scope that shows every Book. */
export const ALL_BOOKS_SCOPE: BookScope = { kind: 'all' };

/** An Entry with no Book is in scope wherever Home is. */
export function isInBookScope(entryBook: BookId | null | undefined, scope: BookScope): boolean {
  const book = bookOrHome(entryBook);
  switch (scope.kind) {
    case 'all':
      return true;
    case 'one':
      return book === scope.bookId;
    case 'all-except':
      return book !== scope.bookId;
  }
}

/** True for a stored value that is a Book scope: `all`, or `one` / `all-except` with a Book id. */
export function isBookScope(value: unknown): value is BookScope {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return false;
  if (value.kind === 'all') return true;
  if (value.kind !== 'one' && value.kind !== 'all-except') return false;
  return 'bookId' in value && typeof value.bookId === 'string' && value.bookId !== '';
}

/** True when any Business Book exists, active or archived. */
export function hasBusinessBook(books: readonly Pick<Book, 'kind'>[]): boolean {
  return books.some((b) => b.kind === 'business');
}

/** True when at least one active (not archived) business Book exists. */
export function hasActiveBusinessBook(books: readonly Book[]): boolean {
  return books.some((b) => b.kind === 'business' && isActiveBook(b));
}

/** The one Book a scope shows, for new Entries to default to; undefined when it shows several. */
export function viewedBookOf(scope: BookScope, books: readonly Book[]): Book | undefined {
  switch (scope.kind) {
    case 'all':
      return undefined;
    case 'one':
      return books.find((b) => b.id === scope.bookId);
    case 'all-except': {
      if (scope.bookId !== HOME_BOOK_ID) return undefined;
      const active = books.filter((b) => b.kind === 'business' && isActiveBook(b));
      return active.length === 1 ? active[0] : undefined;
    }
  }
}
