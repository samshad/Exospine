import type { Account, AccountId } from '../accounts/account';
import type { BookId } from './book';

/** Accounts that lose their default Book when this Book is archived. */
export function accountsClearedByArchive(
  bookId: BookId,
  accounts: readonly Account[],
): AccountId[] {
  return accounts.filter((a) => a.defaultBookId === bookId).map((a) => a.id);
}
