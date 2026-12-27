import { useWaitingEntries } from '@/db';
import { useDeviceToday } from '@/components/domain';
import { addDays, type BookScope } from '@/domain';
import { loadState } from '@/shared/lib/load-status';
import type { PageAddress } from '@/shared/lib/modal-route';
import { requestedOverdueOnly } from '@/shared/lib/new-entry-address';
import { useMemo } from 'react';
import { useLocation } from 'react-router';

import {
  buildScheduledGroups,
  emptyText,
  hasDueRows,
  type ScheduledPageData,
} from '../model/scheduled-page';
import { useBatchPay } from './use-batch-pay';
import { useCatalogReads } from './use-catalog-reads';
import { useRowResolution } from './use-row-resolution';

/** Container for the Scheduled page: waiting Entries of the Book scope, grouped against today. */
export function useScheduledPage(scope: BookScope, address?: PageAddress): ScheduledPageData {
  const location = useLocation();
  const today = useDeviceToday();
  const overdueOnly = requestedOverdueOnly(address?.search ?? location.search);
  const waiting = useWaitingEntries({
    scope,
    dueBy: overdueOnly ? addDays(today, -1) : null,
    kinds: null,
    accountId: null,
  });
  const { lookups, queries } = useCatalogReads();
  const rows = useMemo(() => waiting.data ?? [], [waiting.data]);
  const groups = useMemo(() => buildScheduledGroups(rows, today, lookups), [rows, today, lookups]);
  const onResolve = useRowResolution(lookups, today);
  const batch = useBatchPay(rows, lookups, today, {
    scope,
    dueBy: overdueOnly ? addDays(today, -1) : today,
  });
  return {
    ...loadState([waiting, ...queries]),
    groups,
    books: lookups.books,
    emptyText: emptyText(overdueOnly),
    onResolve,
    payAll: batch.run,
    payAllDisabled: batch.pending || !hasDueRows(groups),
  };
}
