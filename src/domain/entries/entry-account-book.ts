import type { Account } from '../accounts/account';
import { accountMissing } from '../accounts/account-guards';
import type { Book, BookId } from '../books/book';
import type { Entry } from './entry';
import { bookOfCopy } from './entry-copy';
import { isLoanKind } from './entry-facts';

/** The rows a bulk Account move put in another Book, and that Book's name. */
export interface Rebooked {
  readonly count: number;
  readonly bookName: string;
}

/**
 * Whether an Entry's Book follows it to another Account (02 §4.2.4): only when the Book was merely
 * the old Account's default, or the old Account had no default Book and the new one has. A Book
 * the person set by hand stays.
 */
export function bookFollowsAccountMove(
  storedBook: BookId,
  oldAccount: Account | undefined,
  newAccount: Account,
): boolean {
  if (oldAccount === undefined) return true;
  if (oldAccount.defaultBookId === null) return newAccount.defaultBookId !== null;
  return storedBook === oldAccount.defaultBookId;
}

/**
 * Whether an Entry keeps its Book on `account`: when the Account did not change, or the Book was
 * set by hand (`bookFollowsAccountMove`). `stored` is a saved Entry or Transfer half, or a copy not
 * saved yet, as it began. `previousAccounts` holds the Account it sat on.
 */
export function keepsStoredBook(
  stored: Entry,
  account: Account,
  previousAccounts: readonly Account[],
): boolean {
  if (stored.accountId === account.id) return true;
  const old = previousAccounts.find((candidate) => candidate.id === stored.accountId);
  return !bookFollowsAccountMove(stored.bookId, old, account);
}

/**
 * The Book of an Entry, as it began, once it sits on `account` (02 §4.2.4). A loan row keeps its
 * Book, and so does a saved Entry whose old Account no longer exists: nobody can say its Book was
 * only that Account's default. Any other that gives it up takes the new-Entry Book of `account`.
 */
export function bookAfterAccountMove(
  stored: Entry,
  account: Account,
  ctx: {
    accounts: readonly Account[];
    books: readonly Book[];
    viewedBook: Book | undefined;
    /** `stored` is a copy not saved yet; it follows even when its old Account no longer exists. */
    isCopy?: boolean;
  },
): BookId {
  const keeps =
    isLoanKind(stored.kind) ||
    (ctx.isCopy !== true && accountMissing(stored, ctx.accounts)) ||
    keepsStoredBook(stored, account, ctx.accounts);
  return keeps ? stored.bookId : bookOfCopy(account, ctx);
}
