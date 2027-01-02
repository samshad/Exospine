import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import {
  type CategoryHelp,
  type CivilDate,
  hasActiveBusinessBook,
  NO_CATEGORY_HELP,
  recentUseRange,
} from '@/domain';

import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';
import { useBooks } from './use-books';

/**
 * This person's use of the Categories, up to the caller's running day. A failed read is not logged
 * and not shown: the choice then follows the order of the list.
 */
export function useCategoryHelp(today: CivilDate): {
  readonly ready: boolean;
  readonly help: CategoryHelp;
} {
  const { client } = useDatabase();
  const books = useBooks();
  const use = useQuery({
    queryKey: queryKeys.categoryHelp(today),
    queryFn: async () => {
      // Loaded here: the start file may hold no new repository.
      const { readCategoryUse } = await import('../repositories/category-use-repository');
      return readCategoryUse(client, recentUseRange(today));
    },
    // A form never starts with an old count from an earlier visit.
    gcTime: 0,
    // Over midnight an open form keeps its choices.
    placeholderData: keepPreviousData,
  });

  // Kept here too: a failed read of a new day has neither data nor placeholder.
  const [lastUse, setLastUse] = useState(use.data);
  if (use.data !== undefined && use.data !== lastUse) setLastUse(use.data);
  const counted = use.data ?? lastUse;

  // Latched: a read that runs again after a failure is pending once more.
  const answered = !use.isPending && !books.isPending;
  const [wasReady, setWasReady] = useState(answered);
  if (answered && !wasReady) setWasReady(true);

  const hasBusinessBook =
    books.data === undefined ? NO_CATEGORY_HELP.hasBusinessBook : hasActiveBusinessBook(books.data);
  const help = useMemo<CategoryHelp>(
    () => ({
      recent: counted?.recent ?? NO_CATEGORY_HELP.recent,
      everUsed: counted?.everUsed ?? NO_CATEGORY_HELP.everUsed,
      hasBusinessBook,
    }),
    [counted, hasBusinessBook],
  );

  return { ready: wasReady || answered, help };
}
