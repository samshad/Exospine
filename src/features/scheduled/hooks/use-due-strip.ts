import { useWaitingEntries } from '@/db';
import { useDeviceToday } from '@/components/domain';
import type { BookScope } from '@/domain';
import { loadState } from '@/shared/lib/load-status';
import { useMemo } from 'react';

import { dueStrip, type DueStripState } from '../model/due-strip';
import { buildScheduledGroups } from '../model/scheduled-page';
import { useCatalogReads } from './use-catalog-reads';
import { useRowResolution } from './use-row-resolution';

/** Container for the Overview Due Strip: waiting Entries of the Book scope due by today. */
export function useDueStrip(scope: BookScope): DueStripState {
  const today = useDeviceToday();
  const waiting = useWaitingEntries({ scope, dueBy: today, kinds: null, accountId: null });
  const { lookups, queries } = useCatalogReads();
  const strip = useMemo(
    () => dueStrip(buildScheduledGroups(waiting.data ?? [], today, lookups)),
    [waiting.data, today, lookups],
  );
  const onResolve = useRowResolution(lookups, today);
  return { ...loadState([waiting, ...queries]), strip, books: lookups.books, onResolve };
}
