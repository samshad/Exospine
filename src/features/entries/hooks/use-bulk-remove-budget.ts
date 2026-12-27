import { useBulkRemoveBudget, useBulkRemoveReads } from '@/db';
import { useBulkRemove } from '@/components/domain/selection/use-bulk-remove';
import { BULK_REMOVE_BUDGET_FAILED_TEXT, budgetRemovedText } from '../model/bulk-messages';
import type { Selection } from '@/domain';
import type { SelectionActions } from '@/domain';

/**
 * "Remove from this budget" in the Selection bar, offered only while the filter holds one Budget
 * (03 line 649). Writes the selected rows as read now, then toasts with Undo through the shared bulk flow.
 */
export function useBulkRemoveBudgetAction(
  selection: Selection,
  budgetId: string | null,
): { actions: SelectionActions; saving: boolean } {
  const remove = useBulkRemoveBudget();
  const { save, live, undo } = useBulkRemoveReads(selection.keys);
  const run = useBulkRemove({
    selection,
    save,
    live,
    pending: budgetId === null || remove.isPending,
    write: (rows) => remove.mutateAsync({ rows, budgetId: budgetId ?? '' }),
    undo,
    doneText: budgetRemovedText,
    failedText: BULK_REMOVE_BUDGET_FAILED_TEXT,
  });
  return {
    actions: budgetId === null ? {} : { removeBudget: run },
    saving: remove.isPending,
  };
}
