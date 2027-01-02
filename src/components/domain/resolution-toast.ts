import {
  RESOLUTION_UNCHECKED_TEXT,
  type ResolutionOutcome,
  type ResolutionUndo,
  seriesStoppedAtGoal,
  undoRefusedText,
  type UndoRefusal,
} from '@/domain';
import { showUndoToast } from '@/shared/lib/undo-toast';
import { toast } from 'sonner';

import { holdUndone } from './held-entries';

/** Owner text 25: said once, in the toast of the payment that reached the Goal and ended its series. */
export const GOAL_STOPPED_TEXT = 'Goal reached: no more contributions scheduled.';

/**
 * Says what a Pay, Receive or Skip did: a row settled meanwhile says so, a done one offers Undo
 * (and says why when Undo is refused), and a row deleted since says nothing. A failed write stays
 * quiet: the save queue retries it. `runUndo` takes the one resolution back.
 */
export function announceResolution(
  outcome: ResolutionOutcome,
  runUndo: (undo: ResolutionUndo) => Promise<{
    readonly refused: readonly { readonly reason: UndoRefusal }[];
    readonly unchecked?: true;
  }>,
): void {
  if (outcome.kind === 'gone') return;
  if (outcome.kind === 'settled') {
    toast(outcome.text);
    return;
  }
  const text = seriesStoppedAtGoal(outcome.undo)
    ? `${outcome.text} ${GOAL_STOPPED_TEXT}`
    : outcome.text;
  showUndoToast(text, {
    failedMessage: outcome.failedText,
    undo: async () => {
      const done = await holdUndone([outcome.undo], runUndo(outcome.undo));
      if (done.unchecked) {
        toast.error(RESOLUTION_UNCHECKED_TEXT);
        return;
      }
      const [refused] = done.refused;
      if (refused !== undefined) toast(undoRefusedText(refused.reason));
    },
  });
}
