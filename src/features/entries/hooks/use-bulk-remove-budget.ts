import { type SelectionRow, useBulkRemoveBudget, useBulkRemoveReads } from '@/db';
import { useBulkRemove } from '@/components/domain/selection/use-bulk-remove';
import type { TickedPress } from '@/components/domain/selection/use-ticked-press';
import { BULK_REMOVE_BUDGET_FAILED_TEXT, budgetRemovedText } from '../model/bulk-messages';
import type { Selection } from '@/domain';
import type { SelectionActions } from '@/domain';

/**
 * "Remove from this budget" in the Selection bar, offered only while the filter holds one Budget
 * (03 line 649). Writes the selected rows as read for the press, then toasts with Undo through the shared bulk flow.
 */
export function useBulkRemoveBudgetAction(
  selection: Selection,
  press: TickedPress<SelectionRow>,
  budgetId: string | null,
): { actions: SelectionActions; saving: boolean } {
  const remove = useBulkRemoveBudget();
  const { save, undo } = useBulkRemoveReads(selection.keys);
  const run = useBulkRemove({
    selection,
    save,
    press,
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
