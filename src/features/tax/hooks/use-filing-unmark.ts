import { DELETE_UNDO_ICON, deleteTexts } from '@/components/domain/delete-undo';
import { errorMessage } from '@/db';
import { useUndoUnmarkTaxFiling, useUnmarkTaxFiling } from '@/db/tax';
import type { TaxFiling } from '@/domain';
import { useRowRun } from '@/shared/hooks/use-row-run';
import { runUndoable } from '@/shared/lib/archive-toggle';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { type RefObject, useEffect, useRef } from 'react';

import { UNMARKED_TEXT, unmarkFailedText } from '../model/filing-texts';

/**
 * Unmarks a filing at once, with its Undo; one runs at a time. When it ends the focus goes to
 * `headingRef` after the filing went, and back to the pressed button when it stayed.
 */
export function useFilingUnmark(headingRef: RefObject<HTMLHeadingElement | null>) {
  const { mutateAsync } = useUnmarkTaxFiling();
  const { mutateAsync: undoUnmark } = useUndoUnmarkTaxFiling();
  const { run, busy } = useRowRun();
  /** The pressed button, until its filing is known to be gone. */
  const stayed = useRef<HTMLButtonElement | null>(null);
  const wasBusy = useRef(false);

  // Not in `handleError`: the button is still disabled there and would take no focus. Not under an
  // open dialog: its focus trap would blur the field a person types in and focus it anew.
  useEffect(() => {
    if (wasBusy.current && !busy && document.querySelector('[role="dialog"]') === null) {
      const button = stayed.current;
      (button?.isConnected === true ? button : headingRef.current)?.focus();
    }
    wasBusy.current = busy;
  }, [busy, headingRef]);

  const unmark = (filing: TaxFiling, button: HTMLButtonElement) => {
    if (busy) return;
    stayed.current = button;
    runUndoable(run, {
      write: async () => {
        const outcome = await mutateAsync({ taxFilingId: filing.id });
        stayed.current = null;
        // A filing already gone has nothing to undo: quiet.
        return outcome.kind === 'deleted' ? outcome : null;
      },
      undo: undoUnmark,
      icon: DELETE_UNDO_ICON,
      doneText: () => UNMARKED_TEXT,
      // Never shown: `handleError` below takes every failure, to say why.
      failedText: '',
      undoFailedText: deleteTexts('tax filing').undoFailed,
      handleError: (error) => {
        toastIfNotKept(error, unmarkFailedText(errorMessage(error)));
        return true;
      },
    });
  };

  return { unmark, busy };
}
