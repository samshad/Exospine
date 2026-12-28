import type { Account } from '../accounts/account';
import { newEntryBook, type Book, type BookId } from '../books/book';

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
  return { id: newEntryBook(account, books, undefined), isArchived: false };
}
