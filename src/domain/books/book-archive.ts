import type { Account, AccountId } from '../accounts/account';
import { err, ok, type Result } from '../result';
import type { Book, BookId } from './book';

export type BookArchiveRefusal = 'home-book';

/** Home can never be archived. */
export function checkBookArchive(book: Book): Result<true, BookArchiveRefusal> {
  return book.isDefault ? err('home-book') : ok(true);
}

/** Accounts that lose their default Book when this Book is archived. */
export function accountsClearedByArchive(
  bookId: BookId,
  accounts: readonly Account[],
): AccountId[] {
  return accounts.filter((a) => a.defaultBookId === bookId).map((a) => a.id);
}
