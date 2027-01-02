import { useQuery } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';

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
 * and not shown: the choice then follows the order of the list. While `enabled` is false nothing is
 * read and `ready` is false; each time it turns true, `ready` waits for a new count.
 */
export function useCategoryHelp(
  today: CivilDate,
  enabled = true,
): {
  readonly ready: boolean;
  readonly help: CategoryHelp;
} {
  const { client } = useDatabase();
  const books = useBooks();

  // One number per switch of `enabled`: what was counted under another number is not used.
  const [switches, setSwitches] = useState({ enabled, number: enabled ? 0 : 1 });
  let { number } = switches;
  if (switches.enabled !== enabled) {
    number += 1;
    setSwitches({ enabled, number });
  }

  // A key of its own after a switch: a switched-off hook keeps its count in the cache, and neither
  // another hook on the page nor a later opening may get it. The refresh matches the key's start.
  const ownId = useId();
  const dayKey = queryKeys.categoryHelp(today);
  const use = useQuery({
    queryKey: number === 0 ? dayKey : [...dayKey, ownId, number],
    enabled,
    queryFn: async () => {
      // Loaded here: the start file may hold no new repository.
      const { readCategoryUse } = await import('../repositories/category-use-repository');
      return readCategoryUse(client, recentUseRange(today));
    },
    // A form never starts with an old count from an earlier visit.
    gcTime: 0,
  });

  // Over midnight an open form keeps its choices: a new day has no data while it is read, or when
  // that read fails.
  const [kept, setKept] = useState({ number, use: use.data, ready: false });
  const same = kept.number === number;
  const lastUse = same ? kept.use : undefined;
  const wasReady = same && kept.ready;
  const counted = use.data ?? lastUse;
  // Latched: a read that runs again after a failure is pending once more.
  const ready = wasReady || (!use.isPending && !books.isPending);
  if ((use.data !== undefined && use.data !== lastUse) || ready !== wasReady) {
    setKept({ number, use: counted, ready });
  }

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

  return { ready, help };
}
