import { UNDO_UNCHECKED_TEXT } from '@/components/domain';
import { holdPaymentsOf } from '@/components/domain/held-payments';
import { type LateUndoGroup, useUndoGroup } from '@/db';
import { useReadTaxPaidAgain } from '@/db/tax';
import type { Entry } from '@/domain';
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
 * filing of a tax payment is held while its Undo waits (#706).
 */
export function useUndoGroupToast() {
  const undoGroup = useUndoGroup(announceLateUndoGroup);
  const readPaid = useReadTaxPaidAgain();
  return (message: string, groupId: string, rows: readonly Entry[]) => {
    showUndoToast(message, {
      undo: () => holdPaymentsOf(rows, undoGroup.mutateAsync(groupId), readPaid),
      failedMessage: undoFailedMessage,
      uncheckedMessage: UNDO_UNCHECKED_TEXT,
    });
  };
}
