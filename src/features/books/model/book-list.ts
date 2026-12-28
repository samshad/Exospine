import { type Book, bySortOrder } from '@/domain';

/** Manage Books' three parts: Home, active business Books, archived business Books. */
export interface BookList {
  readonly home: Book | null;
  readonly active: readonly Book[];
  readonly archived: readonly Book[];
}

export function buildBookList(books: readonly Book[]): BookList {
  const business = books.filter((book) => !book.isDefault);
  return {
    home: books.find((book) => book.isDefault) ?? null,
    active: business.filter((book) => !book.isArchived).sort(bySortOrder),
    archived: business.filter((book) => book.isArchived).sort(bySortOrder),
  };
}
