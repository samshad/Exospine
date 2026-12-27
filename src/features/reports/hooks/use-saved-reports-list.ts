import { useHeldOrder } from '@/components/domain';
import { useReorderSavedReports, useSavedReports } from '@/db';
import type { SavedReportId } from '@/domain';
import { loadState } from '@/shared/lib/load-status';
import { movedOrder, orderedItems } from '@/shared/lib/reorder';

/** How many Saved Reports the Reports hub shows as chips. */
export const HUB_SAVED_CHIPS_MAX = 4;

/** The hub's Saved Report chips (the first few) and how many there are; none while the list loads or failed. */
export function useHubSavedReports() {
  const reports = useSavedReports().data ?? [];
  return { chips: reports.slice(0, HUB_SAVED_CHIPS_MAX), total: reports.length };
}

/**
 * Container for the Saved Custom Reports list: the saved order, the dragged order held until it is
 * saved, and a move written at once (a failed write puts the order back and toasts).
 */
export function useSavedReportsList() {
  const query = useSavedReports();
  const reorder = useReorderSavedReports();
  const saved = query.data ?? [];
  const { held, moveTo } = useHeldOrder({
    open: saved,
    write: (next, options) => {
      reorder.mutate({ current: saved, orderedIds: next }, options);
    },
  });
  const reports = orderedItems(saved, held);
  return {
    ...loadState([query]),
    reports,
    onMoveTo: (id: SavedReportId, index: number) => {
      const target = reports[index]?.id;
      if (target !== undefined) moveTo(movedOrder(saved, held, id, target));
    },
  };
}
