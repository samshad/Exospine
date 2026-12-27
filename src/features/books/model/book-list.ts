import type { Book } from '@/domain';

/** Manage Books' three parts: Home, active business Books, archived business Books. */
export interface BookList {
  readonly home: Book | null;
  readonly active: readonly Book[];
  readonly archived: readonly Book[];
}

const bySortOrder = (a: Book, b: Book) => a.sortOrder - b.sortOrder;

export function buildBookList(books: readonly Book[]): BookList {
  const business = books.filter((book) => !book.isDefault);
  return {
    home: books.find((book) => book.isDefault) ?? null,
    active: business.filter((book) => !book.isArchived).sort(bySortOrder),
    archived: business.filter((book) => book.isArchived).sort(bySortOrder),
  };
}
