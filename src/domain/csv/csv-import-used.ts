import type { Account, AccountId } from '../accounts/account';
import type { Book, BookId } from '../books/book';
import type { Category, CategoryId } from '../categories/category';
import type { Entry } from '../entries/entry';

interface NewRecords {
  readonly categories: readonly Category[];
  readonly books: readonly Book[];
  readonly accounts: readonly Account[];
}

/**
 * The new records a saved Entry uses. A row can be refused after they were planned, and what only
 * that row needed must not be created.
 */
export function keepUsedRecords(entries: readonly Entry[], planned: NewRecords): NewRecords {
  const categoryIds = new Set<CategoryId | null>(
    entries.flatMap((e) => [e.categoryId, e.subcategoryId]),
  );
  for (const c of planned.categories) {
    if (c.parentId !== null && categoryIds.has(c.id)) categoryIds.add(c.parentId);
  }
  const bookIds = new Set<BookId>(entries.map((e) => e.bookId));
  const accountIds = new Set<AccountId | null>(entries.map((e) => e.accountId));

  return {
    categories: planned.categories.filter((c) => categoryIds.has(c.id)),
    books: planned.books.filter((b) => bookIds.has(b.id)),
    accounts: planned.accounts.filter((a) => accountIds.has(a.id)),
  };
}
