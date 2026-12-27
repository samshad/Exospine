import { heldEntries } from '@/components/domain/held-entries';
import { heldLoanActions } from '@/components/domain/held-loan-actions';
import { useSaveState } from '@/db';
import { type LoanId, parseLoanId } from '@/domain';
import { LOAN_UNCHECKED_TEXT } from '@/domain/loans/loan-pay-text';
import {
  type EditorSession,
  type EditorSessionControls,
  useEditorSession,
} from '@/shared/hooks/use-editor-session';
import { useHoldsAny } from '@/shared/hooks/use-held-saves';
import { useKeptSave } from '@/shared/hooks/use-kept-save';
import { useHeldBefore } from '@/shared/hooks/use-held-before';
import { useLeaveWhileKept } from '@/shared/hooks/use-leave-while-kept';
import type { KeptState } from '@/shared/lib/kept-state';
import { isRetryingSave, RetryingSaveError, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { guardEveryPress, SECOND_PRESS_MS } from '@/shared/lib/second-press';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { toast } from 'sonner';

import { isSavedLoanRow, loanKindOf } from '../model/sections/loan';
import type { OpenedEntries } from './use-held-before';

/**
 * How a kept save ended; `reason` is null when only the lasting message knows why (ADR 0048).
 * `unchecked`: it was sent, but nobody could read whether it stands. Only the save of a Loan's row
 * and a payment are checked.
 */
type Landing =
  | { readonly kind: 'landed' }
  | { readonly kind: 'unchecked' }
  | { readonly kind: 'refused'; readonly reason: string | null };

/**
 * The one place that decides whether a kept save really landed, and if not, why; null when the
 * Save Tracker did not keep it and it is not unchecked either. A save that needs a check after its write gives the error a
 * `settled` that waits for the check too, and `whyNot`: the hold of the Entry listens to the same.
 */
function landingOf(error: unknown): Promise<Landing> | null {
  if (error instanceof UncheckedSaveError) return Promise.resolve({ kind: 'unchecked' });
  if (!isRetryingSave(error)) return null;
  const { settled, whyNot, unchecked } = error;
  const end = settled.then<Landing>((saved) =>
    saved ? { kind: 'landed' } : { kind: 'refused', reason: whyNot() },
  );
  if (unchecked === undefined) return end;
  const unsure = unchecked.then<Landing>(() => {
    // The check goes on: found written, nothing more is said; found not written, that is told.
    void end.then((late) => {
      if (late.kind === 'refused' && late.reason !== null) toast.error(late.reason);
    });
    return { kind: 'unchecked' };
  });
  return Promise.race([unsure, end]);
}

/** What a kept save does at its end, as the same save would do at once. */
interface AfterWait {
  /** False for "Save & add another", which stays open. */
  readonly close: boolean;
  /** Its toast and, when it stays open, the fresh form. Runs also after the editor was left. */
  readonly landed: () => void;
  /**
   * Runs only in an open editor, where everything is on again. `close` closes it without a question:
   * for when what was typed has no use any more.
   */
  readonly refused: (reason: string | null, close: () => void) => void;
  /** What `unchecked` says, when the text of a Loan's row does not fit. */
  readonly uncheckedText?: string;
}

/** The editor session of the Entry and Transfer editors, which wait for a save that is kept. */
export interface SavingSession extends EditorSession {
  /** What both Views show of the session, ready to spread into their data. */
  readonly shown: EditorSessionControls & {
    /** Every field is off: a write runs or waits, or the editor closes and is not gone yet. */
    readonly saving: boolean;
    readonly writing: boolean;
    readonly kept: KeptState;
  };
  /**
   * True while a write runs or a kept one waits, also one of an earlier editor of this Entry:
   * nothing may write, change, reset or switch.
   */
  readonly locked: () => boolean;
  /**
   * Takes the error of a failed write; true when it was kept, and the editor now waits for it, or
   * when it may be saved but could not be checked: then the editor closes, so that the same Entry is
   * not saved twice.
   */
  readonly wait: (error: unknown, after: AfterWait) => boolean;
}

/**
 * Whether Save waits for a held payment of the Loan whose next Installment it would take (a new link
 * of the Loan section's `slice`; a saved loan row keeps its own), and the line that says why, as the
 * Loan's payment dialog shows it. The fields stay on.
 */
export function useLoanWait(slice: unknown, { shown }: SavingSession) {
  const link = slice as Parameters<typeof isSavedLoanRow>[0];
  const taken =
    link.loanId !== null && loanKindOf(link) !== null && !isSavedLoanRow(link)
      ? parseLoanId(link.loanId)
      : null;
  const loanId = taken?.ok ? taken.value : null;
  const ids: `pay:${LoanId}`[] = loanId === null ? [] : [`pay:${loanId}`];
  const loanWaits = useHoldsAny(heldLoanActions, ids);
  const { failedSinceIdle } = useSaveState();
  const { kept } = shown;
  return { loanWaits, kept: { ...kept, kept: kept.kept || (loanWaits && failedSinceIdle) } };
}

/**
 * `useEditorSession` that also waits for a kept save (#663). Meanwhile nothing can write and
 * leaving asks nothing, because the save goes on without the editor.
 */
export function useSavingSession(
  onClose: () => void,
  dirty: boolean,
  opened: OpenedEntries,
): SavingSession {
  const { kept, keep } = useKeptSave();
  const { unsavedCount, failedSinceIdle } = useSaveState();
  const before = useHeldBefore(heldEntries, opened);
  // Gone: locked until it has closed.
  const heldBefore = before !== false;
  const session = useEditorSession(onClose, dirty && !kept && !heldBefore);
  const { blocker, submitting, saved, left } = session;
  const waiting = useRef(false);
  // A write of its own ended in closing it: off until it is gone, for its row may be gone already.
  const [closing, setClosing] = useState(false);
  // It goes back already: a browser takes a moment for that, and must not go twice. Only a moment,
  // because an open question can take the way back for its answer.
  const leaving = useRef(false);
  const startLeaving = () => {
    leaving.current = true;
    setTimeout(() => {
      leaving.current = false;
    }, SECOND_PRESS_MS);
  };
  const leave = () => {
    if (!leaving.current) {
      startLeaving();
      onClose();
    }
    guardEveryPress();
  };
  const closeGone = useEffectEvent(leave);
  useEffect(() => {
    if (before === 'gone') closeGone();
  }, [before]);

  useLeaveWhileKept(kept, blocker, startLeaving);

  const wait: SavingSession['wait'] = (error, after) => {
    const { landed, refused, uncheckedText = LOAN_UNCHECKED_TEXT } = after;
    const close = () => {
      saved.current = true;
      setClosing(true);
      leave();
    };
    const landing = landingOf(error);
    if (landing === null) return false;
    waiting.current = true;
    leaving.current = false;
    let end: Landing = { kind: 'landed' };
    let done = false;
    const say = () => {
      if (end.kind === 'unchecked') toast.error(uncheckedText);
      else landed();
    };
    const settled = landing.then((now) => {
      waiting.current = false;
      end = now;
      return now.kind !== 'refused';
    });
    keep(new RetryingSaveError(settled), () => {
      done = true;
      if (after.close || end.kind === 'unchecked') close();
      say();
    });
    // After `keep`, which listened first and runs nothing once the editor was left.
    void settled.then(() => {
      if (end.kind !== 'refused') {
        if (!done) say();
      } else if (!left.current) refused(end.reason, close);
      else if (end.reason !== null) toast.error(end.reason);
    });
    return true;
  };

  const run: EditorSession['run'] = (write, done, failed, options) => {
    if (submitting.current || waiting.current || heldBefore) return;
    const close = options?.close ?? 'after';
    const closes = () => {
      setClosing(true);
      startLeaving();
    };
    if (close === 'before') closes();
    session.run(
      write,
      (result) => {
        if (close === 'after') closes();
        done(result);
      },
      failed,
      options,
    );
  };

  const waits = session.controls.saving || kept || heldBefore;
  const controls = {
    ...session.controls,
    cancel: () => {
      if (leaving.current) return;
      if (waiting.current || heldBefore) startLeaving();
      session.controls.cancel();
    },
  };

  return {
    ...session,
    run,
    controls,
    shown: {
      ...controls,
      // Every field and every control that writes is off, as `locked` says, and while it closes.
      saving: waits || closing,
      writing: session.controls.saving,
      // On its way for the first time is not "not saved" yet, unless saves fail or do not answer.
      kept: { kept: kept || (waits && failedSinceIdle), unsavedCount },
    },
    locked: () => submitting.current || waiting.current || heldBefore,
    wait,
  };
}
