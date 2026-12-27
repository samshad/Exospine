import type { KeptState } from '@/shared/lib/kept-state';
import { isRetryingSave } from '@/shared/lib/retrying-save';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { toast } from 'sonner';

import {
  type EditorSession,
  type EditorSessionControls,
  useEditorSession,
} from './use-editor-session';
import { type OpenedHeld, useHeldBefore } from './use-held-before';
import { createHeldSaves, type HeldSaves } from './use-held-saves';
import { useKeptSave } from './use-kept-save';
import { useLeaveWhileKept } from './use-leave-while-kept';

/** The row a form edits, and where its saves are held, so that the form opened again waits. */
export interface OpenedRowHold extends OpenedHeld<string> {
  readonly held: HeldSaves<string>;
}

/** An editor that says nothing of an earlier save: never held, so nothing is read. */
const NOT_HELD: OpenedRowHold = {
  held: createHeldSaves<string>(),
  ids: [],
  readAgain: () => Promise.resolve({ data: null, isSuccess: false, isFetching: false }),
};

/** What a form tells of itself, so that it can say why a save that waited was refused. */
export interface FormSave {
  /** The save keys of its own create and edit. */
  readonly keys: readonly string[];
  /** Replaced by each change in the form. */
  readonly edits: object;
}

/** What the dialog of an editor that waits is given, ready to spread into its data. */
export interface WaitingSessionControls extends EditorSessionControls {
  /** While `keptSave.kept`, the fields and every button that writes are off and only Cancel is on. */
  readonly keptSave: KeptState;
}

export interface WaitingSession extends EditorSession {
  readonly shown: WaitingSessionControls;
  /**
   * Takes the error of a failed save; true when the Save Tracker kept it. The editor then waits for
   * the error's `settled`. True: an editor that is still open closes, then `landed` runs, also after
   * the editor was left. False: everything is on again, and `whyNot` is said when it has something.
   * A save with a check after its write must give a `settled` that waits for that check too.
   */
  readonly wait: (error: unknown, landed: () => void) => boolean;
  /**
   * `run` for the form's Delete: a kept one is waited for too, because a Save after it would change
   * no row and still say "Saved.". Not for Archive: an edit saved after that one is stored.
   */
  readonly runRemove: EditorSession['run'];
}

/**
 * `useEditorSession` that also waits for a kept save (#700). Meanwhile nothing can write and leaving
 * asks nothing, because the save goes on without the editor. `unsavedCount` is for the line that
 * says why Save is off. With `opened`, a form of a row whose earlier save is still held waits the
 * same way until the stored row is read again, and closes when that save took the row away.
 */
export function useWaitingSession(
  onClose: () => void,
  dirty: boolean,
  unsavedCount: number,
  opened: OpenedRowHold = NOT_HELD,
  form?: FormSave,
): WaitingSession {
  const own = useKeptSave();
  const before = useHeldBefore(opened.held, opened);
  const { keep } = own;
  const kept = own.kept || before !== false;
  const session = useEditorSession(onClose, dirty && !kept);
  // The edits as they were saved when that save was refused; null when none was.
  const [refused, setRefused] = useState<object | null>(null);
  const waiting = useRef(false);
  // It goes back already, which takes a browser a moment: a landing meanwhile must not go twice.
  const leaving = useRef(false);
  const startLeaving = () => {
    leaving.current = true;
  };
  useLeaveWhileKept(kept, session.blocker, startLeaving);

  const closeGone = useEffectEvent(() => {
    if (leaving.current) return;
    startLeaving();
    // Still `kept`, so nothing is dirty and leaving asks nothing.
    onClose();
  });
  useEffect(() => {
    if (before === 'gone') closeGone();
  }, [before]);

  const waitFor = (error: unknown, landed: () => void, said: object | null): boolean => {
    if (!isRetryingSave(error)) return false;
    waiting.current = true;
    leaving.current = false;
    keep(error, () => {
      session.saved.current = true;
      if (!leaving.current) onClose();
    });
    // After `keep`, which listened first and runs nothing once the editor was left.
    void error.settled.then((saved) => {
      waiting.current = false;
      const reason = saved ? null : error.whyNot();
      if (saved) landed();
      else if (reason !== null) toast.error(reason);
      else setRefused(said);
    });
    return true;
  };

  // Only a Save has a sentence for the form: the form's keys are those of its create and edit.
  const wait: WaitingSession['wait'] = (error, landed) =>
    waitFor(error, landed, form?.edits ?? null);

  const run: EditorSession['run'] = (...write) => {
    if (waiting.current || before !== false) return;
    setRefused(null);
    session.run(...write);
  };

  const runRemove: EditorSession['run'] = (write, done, failed, options) => {
    const waitThenFail = (error: unknown) => {
      waitFor(error, () => undefined, null);
      failed?.(error);
    };
    run(write, done, waitThenFail, options);
  };

  const cancel = () => {
    if (waiting.current || before !== false) {
      if (leaving.current) return;
      startLeaving();
    }
    session.controls.cancel();
  };

  return {
    ...session,
    run,
    wait,
    runRemove,
    shown: {
      ...session.controls,
      cancel,
      saving: session.controls.saving || kept,
      keptSave: {
        kept,
        unsavedCount,
        refusedKeys: refused !== null && refused === form?.edits ? form.keys : undefined,
      },
    },
  };
}
