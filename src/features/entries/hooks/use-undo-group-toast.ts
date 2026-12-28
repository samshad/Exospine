import { UNDO_UNCHECKED_TEXT } from '@/components/domain';
import { holdPaymentsOf } from '@/components/domain/held-payments';
import { type LateUndoGroup, useUndoGroup } from '@/db';
import { useReadTaxPaidAgain } from '@/db/tax';
import type { Entry } from '@/domain';
import { entriesRestoredText, withLostLinks } from '@/domain/recently-deleted/lost-link-text';
import { showUndoToast } from '@/shared/lib/undo-toast';
import { toast } from 'sonner';

import { undoFailedMessage } from './undo-failed-message';

/** Says what became of an Undo the Save Tracker kept; one that was done late stays quiet. */
function announceLateUndoGroup(outcome: LateUndoGroup): void {
  toast.error(
    outcome.kind === 'unchecked' ? UNDO_UNCHECKED_TEXT : undoFailedMessage(outcome.error),
  );
}

/**
 * Says that Entries were deleted, with an Undo button for that delete action (`groupId`). An Undo
 * that failed or could not be checked says so, now or later. `rows`: what was deleted, so that the
 * filing of a tax payment is held while its Undo waits (#706). A done Undo is silent, unless the
 * Entries came back without a link: that is said.
 */
export function useUndoGroupToast() {
  const undoGroup = useUndoGroup(announceLateUndoGroup);
  const readPaid = useReadTaxPaidAgain();
  return (message: string, groupId: string, rows: readonly Entry[]) => {
    showUndoToast(message, {
      undo: async () => {
        const result = await holdPaymentsOf(rows, undoGroup.mutateAsync(groupId), readPaid);
        if (result.kind === 'done' && result.lost !== undefined) {
          const back = result.guarded.length;
          toast(withLostLinks(entriesRestoredText(back), back, result.lost));
        }
      },
      failedMessage: undoFailedMessage,
      uncheckedMessage: UNDO_UNCHECKED_TEXT,
    });
  };
}
