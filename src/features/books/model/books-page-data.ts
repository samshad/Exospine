import type { LoadStatus } from '@/shared/lib/load-status';
import type { BookList } from './book-list';

export interface BooksPageData {
  readonly status: LoadStatus;
  readonly list: BookList;
  /** Reads the Books again after a failed read. */
  readonly retry: () => void;
}
