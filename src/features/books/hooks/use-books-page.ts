import { useBooks } from '@/db';
import { loadState } from '@/shared/lib/load-status';
import { useMemo } from 'react';

import { buildBookList } from '../model/book-list';
import type { BooksPageData } from '../model/books-page-data';

/** Container for Manage Books: the stored Books, split into Home, active and archived. */
export function useBooksPage(): BooksPageData {
  const books = useBooks();
  const list = useMemo(() => buildBookList(books.data ?? []), [books.data]);
  return {
    ...loadState([books]),
    list,
  };
}
