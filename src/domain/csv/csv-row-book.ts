import type { Account } from '../accounts/account';
import { bookForNewEntry, type Book, type BookId } from '../books/book';

/**
 * The Book of an imported row. A row that names none (a bank file) takes the default Book of the
 * Account finally chosen, so this runs after the Import Check's Account overrides.
 */
export function bookOfRow(
  named: Book | undefined,
  account: Account,
  books: readonly Book[],
): { id: BookId; isArchived: boolean } {
  if (named !== undefined) return named;
  const accountDefaultBook = books.find((book) => book.id === account.defaultBookId);
  return { id: bookForNewEntry({ accountDefaultBook, viewedBook: undefined }), isArchived: false };
}
