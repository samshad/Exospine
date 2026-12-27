import { useAccounts, useBooks, useCategories } from '@/db';
import { useMemo } from 'react';

import type { ScheduledLookups } from '../model/scheduled-page';

/** The Accounts, Books and Categories a row's block check and labels read, with their queries. */
export function useCatalogReads() {
  const accounts = useAccounts();
  const books = useBooks();
  const categories = useCategories();
  const lookups: ScheduledLookups = useMemo(
    () => ({
      accounts: accounts.data ?? [],
      books: books.data ?? [],
      categories: categories.data ?? [],
    }),
    [accounts.data, books.data, categories.data],
  );
  return { lookups, queries: [accounts, books, categories] };
}
