import { toastIfNotKept, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { UNDO_WINDOW_MS } from '@/shared/lib/undo-window';
import type { ReactNode } from 'react';
import { toast } from 'sonner';

interface UndoToastOptions {
  icon?: ReactNode;
  undo: () => Promise<unknown>;
  /** A function when the text depends on why the Undo failed. */
  failedMessage: string | ((error: unknown) => string);
  /** Said instead when the Undo was sent but could not be checked; needed when `undo` checks its write. */
  uncheckedMessage?: string | undefined;
}

/** Where a person's own typing or picking has its own undo. */
const OWN_UNDO = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** What Ctrl+Z or Cmd+Z presses: one entry for each Undo still open, the oldest first. */
const openUndos: (() => void)[] = [];

const isUndoKeys = (event: KeyboardEvent): boolean =>
  (event.ctrlKey || event.metaKey) &&
  !event.shiftKey &&
  !event.altKey &&
  !event.repeat &&
  event.key.toLowerCase() === 'z';

const isInField = (node: EventTarget | null): boolean =>
  node instanceof Element && node.closest(OWN_UNDO) !== null;

function onKeyDown(event: KeyboardEvent): void {
  if (event.defaultPrevented || !isUndoKeys(event)) return;
  if (isInField(event.target) || isInField(document.activeElement)) return;
  const newest = openUndos.at(-1);
  if (newest === undefined) return;
  event.preventDefault();
  newest();
}

/** Lets the keys press this Undo; the returned function ends that. */
function offerKeys(press: () => void): () => void {
  const target = window;
  if (openUndos.length === 0) target.addEventListener('keydown', onKeyDown);
  openUndos.push(press);
  return () => {
    const at = openUndos.indexOf(press);
    if (at === -1) return;
    openUndos.splice(at, 1);
    if (openUndos.length === 0) target.removeEventListener('keydown', onKeyDown);
  };
}

/**
 * A toast with an Undo button for the 5-second window; Ctrl+Z or Cmd+Z presses the newest one
 * outside a field. `undo` runs at most once.
 */
export function showUndoToast(message: string, options: UndoToastOptions): void {
  let used = false;
  const undoOnce = () => {
    if (used) return;
    used = true;
    end();
    options.undo().catch((error: unknown) => {
      const { failedMessage, uncheckedMessage } = options;
      const failed = typeof failedMessage === 'string' ? failedMessage : failedMessage(error);
      const isUnchecked = error instanceof UncheckedSaveError;
      toastIfNotKept(error, isUnchecked ? (uncheckedMessage ?? failed) : failed);
    });
  };
  const withdraw = offerKeys(() => {
    undoOnce();
    toast.dismiss(id);
  });
  const end = () => {
    clearTimeout(timer);
    withdraw();
  };
  const timer = setTimeout(end, UNDO_WINDOW_MS);
  const id = toast(message, {
    icon: options.icon,
    duration: UNDO_WINDOW_MS,
    action: { label: 'Undo', onClick: undoOnce },
    onDismiss: end,
    onAutoClose: end,
  });
}
