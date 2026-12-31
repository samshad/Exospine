import { heldBack, holdEntries } from '@/components/domain/held-entries';
import { allGone, type TickedPress } from '@/components/domain/selection/use-ticked-press';
import { holdPaymentsOf } from '@/components/domain/held-payments';
import { type SelectionRow, useBulkDelete, useSaveState } from '@/db';
import { useReadTaxPaidAgain } from '@/db/tax';
import { useWriteOnce } from '@/shared/hooks/use-write-once';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { toast } from 'sonner';

import { bulkDeleteFailedText, bulkDeletedText, nothingDeletedText } from '../model/bulk-messages';
import { useUndoGroupToast } from './use-undo-group-toast';
import type { Selection } from '@/domain';
import type { SelectionActions } from '@/domain';

/**
 * Delete in the Selection bar: no confirm (ADR 0017). The toast and Undo hang off the promise, and
 * the selection clears once something was deleted (D12, D20). A refused write shows the failure text; one the
 * Save Tracker retries stays quiet (ADR 0024). The rows are held until it is settled, as the Delete
 * of an editor holds them: a Save would turn a row that is gone into half a Transfer.
 */
export function useBulkDeleteAction(
  selection: Selection,
  press: TickedPress<SelectionRow>,
): {
  actions: SelectionActions;
  saving: boolean;
} {
  const bulkDelete = useBulkDelete();
  const showUndo = useUndoGroupToast();
  const once = useWriteOnce();
  const readPaid = useReadTaxPaidAgain();
  const save = useSaveState();
  const run = () => {
    if (bulkDelete.isPending) return;
    press(bulkDeleteFailedText, (rows, keys) => {
      if (allGone(rows, keys, nothingDeletedText)) return;
      const ticked = rows.map((row) => row.entry);
      if (heldBack(ticked, save)) return;
      once(() => {
        const write = holdEntries(ticked, bulkDelete.mutateAsync({ rows }));
        return holdPaymentsOf(ticked, write, readPaid);
      })
        ?.then(({ groupId, done, skipped }) => {
          if (groupId === null) {
            toast.warning(nothingDeletedText(skipped));
            return;
          }
          selection.clear();
          showUndo(bulkDeletedText(done, skipped), groupId, ticked);
        })
        .catch((error: unknown) => {
          toastIfNotKept(error, bulkDeleteFailedText);
        });
    });
  };
  return { actions: { delete: run }, saving: bulkDelete.isPending };
}
