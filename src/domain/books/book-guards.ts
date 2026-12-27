import { err, ok, type Result } from '../result';
import type { Book } from './book';

export type BookUsageCheck = 'entries' | 'budgets' | 'loans' | 'taxFilings' | 'deletedItems';
/** How many things use the Book, per kind of use. */
export type BookUsage = Readonly<Record<BookUsageCheck, number>>;
export type BookDeleteRefusal = 'home-book' | 'in-use';

/**
 * The Home Book, live use, a live Budget, a live Loan, a Tax Filing or a Recently Deleted item
 * naming it keeps a Book (02 §4.2).
 */
export function checkBookDelete(book: Book, usage: BookUsage): Result<true, BookDeleteRefusal> {
  if (book.isDefault) return err('home-book');
  const { entries, budgets, loans, taxFilings, deletedItems } = usage;
  if (entries > 0 || budgets > 0 || loans > 0 || taxFilings > 0 || deletedItems > 0)
    return err('in-use');
  return ok(true);
}
