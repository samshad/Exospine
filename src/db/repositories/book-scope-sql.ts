import { type BookScope, HOME_BOOK_ID } from '@/domain';

import type { SqlFragment } from './sql-fragment';

/** An Entry's Book id for SQL, falling back to Home when the Entry has none. Over `entries e`. */
export const ENTRY_BOOK_SQL = `COALESCE(NULLIF(e.book_id, ''), '${HOME_BOOK_ID}')`;

/** The Book scope as one SQL condition over `entries e`; null when the scope is every Book. */
export function scopeFragment(scope: BookScope): SqlFragment | null {
  switch (scope.kind) {
    case 'all':
      return null;
    case 'one':
      return { sql: `${ENTRY_BOOK_SQL} = ?`, params: [scope.bookId] };
    case 'all-except':
      return { sql: `${ENTRY_BOOK_SQL} <> ?`, params: [scope.bookId] };
  }
}
