import { type RefObject, useEffect, useRef, useState } from 'react';

import { guardSecondPress } from '@/shared/lib/second-press';

import {
  type DiscardBlocker,
  type DiscardDialog,
  useDiscardBlocker,
  useDiscardDialog,
} from './use-discard-blocker';

/** The three controls every session editor hands its dialog, ready to spread. */
export interface EditorSessionControls {
  readonly saving: boolean;
  readonly cancel: () => void;
  readonly discard: DiscardDialog;
}

/**
 * When a write closes the editor. `after` (default): once it succeeds. `before`: first, then
 * the write runs (Delete). `stay-open`: never (Save & add another, Copy to account).
 */
export type EditorRunClose = 'after' | 'before' | 'stay-open';

export interface EditorSession {
  readonly submitting: RefObject<boolean>;
  readonly saved: RefObject<boolean>;
  /** True once the editor is off the screen: a message in it would reach nobody. */
  readonly left: RefObject<boolean>;
  readonly blocker: DiscardBlocker;
  /**
   * Runs one write the editor started. `done` runs after the editor closes; the toast
   * hangs off the promise, so it shows even if the editor unmounted first. A failed write
   * calls `failed` with the error and stays open (a `before` write has already closed).
   */
  readonly run: <T>(
    write: () => Promise<T>,
    done: (result: T) => void,
    failed?: (error: unknown) => void,
    options?: { readonly close?: EditorRunClose },
  ) => void;
  /**
   * `saving` is true while a write runs. `cancel` lets a write in flight finish first:
   * closing then would drop or orphan it. `discard` waits for a write in flight.
   */
  readonly controls: EditorSessionControls;
}

/** The in-flight guard, "saved" flag and discard blocker every editor shares. */
export function useEditorSession(onClose: () => void, dirty: boolean): EditorSession {
  const submitting = useRef(false);
  const saved = useRef(false);
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);
  const [busy, setBusy] = useState(false);
  const blocker = useDiscardBlocker(() => dirty && !saved.current);

  const run: EditorSession['run'] = (write, done, failed, options) => {
    if (submitting.current) return;
    const close = options?.close ?? 'after';
    submitting.current = true;
    setBusy(true);
    if (close === 'before') {
      saved.current = true;
      onClose();
      guardSecondPress();
    }
    write()
      .then((result) => {
        if (close === 'after') {
          saved.current = true;
          onClose();
          guardSecondPress();
        }
        done(result);
      })
      .catch((error: unknown) => {
        failed?.(error);
      })
      .finally(() => {
        submitting.current = false;
        setBusy(false);
      });
  };

  const cancel = () => {
    if (!submitting.current) onClose();
  };

  const discard = useDiscardDialog(blocker, busy, submitting);

  return {
    submitting,
    saved,
    left,
    blocker,
    run,
    controls: { saving: busy, cancel, discard },
  };
}
