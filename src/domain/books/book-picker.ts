import { bySortOrder } from '../sort-order';
import { isActiveBook, HOME_BOOK_ID, type Book, type BookId } from './book';
import { hasActiveBusinessBook } from './book-scope';

/** Active Books (Home first, then sort order) plus the current value when archived. */
export function pickableBooks(books: readonly Book[], value: BookId | null): Book[] {
  return books
    .filter((b) => isActiveBook(b) || b.id === value)
    .sort((a, b) => {
      if (a.id === HOME_BOOK_ID) return b.id === HOME_BOOK_ID ? 0 : -1;
      if (b.id === HOME_BOOK_ID) return 1;
      return bySortOrder(a, b);
    });
}

export function isBookPickerShown(books: readonly Book[], value: BookId | null): boolean {
  return hasActiveBusinessBook(books) || (value !== null && value !== HOME_BOOK_ID);
}
