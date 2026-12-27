import {
  type Account,
  type AccountId,
  type Book,
  type BookId,
  type Entry,
  keepsStoredBook,
} from '@/domain';

import { newEntryBook } from './entry-form';

/** The Books a Transfer form chose by hand; null follows the half's Account. */
export interface TransferBookChoice {
  fromId: AccountId | null;
  toId: AccountId | null;
  fromBookId: BookId | null;
  toBookId: BookId | null;
}

export interface TransferBookContext {
  accounts: readonly Account[];
  books: readonly Book[];
  /** The one Book the viewed scope shows. */
  viewedBook: Book | undefined;
  /** The saved halves, From first; null on a new Transfer. */
  halves: readonly [Entry, Entry] | null;
}

/**
 * The Book of each half. One picked by hand stays. Otherwise a saved half keeps its Book unless
 * its Account changed and the Book was only following the old Account (02 §4.2.4); a new half
 * takes its Account's new-Entry Book (S4).
 */
export function transferBooks(
  choice: TransferBookChoice,
  ctx: TransferBookContext,
): { from: BookId; to: BookId } {
  const pick = (picked: BookId | null, accountId: AccountId | null, stored: Entry | undefined) => {
    if (picked !== null) return picked;
    // Same Account: the stored Book stays, even when that Account is no longer listed.
    if (stored?.accountId === accountId) return stored.bookId;
    const account = ctx.accounts.find((candidate) => candidate.id === accountId);
    if (
      stored !== undefined &&
      account !== undefined &&
      keepsStoredBook(stored, account, ctx.accounts)
    ) {
      return stored.bookId;
    }
    return newEntryBook(account, ctx.books, ctx.viewedBook);
  };
  return {
    from: pick(choice.fromBookId, choice.fromId, ctx.halves?.[0]),
    to: pick(choice.toBookId, choice.toId, ctx.halves?.[1]),
  };
}
