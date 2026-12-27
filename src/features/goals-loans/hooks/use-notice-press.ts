import { useKeptSave } from '@/shared/hooks/use-kept-save';
import { useWriteOnce } from '@/shared/hooks/use-write-once';
import { captureOpener, focusBack, type Opener } from '@/shared/lib/focus-opener';
import { toastIfNotKept, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { spendHeldKeys } from '@/shared/lib/second-press';
import { useLayoutEffect, useRef } from 'react';

import { LOAN_ACTION_FAILED_TEXT } from '../model/loan-action-text';

/** When the notice goes with the pressed button, the focus goes to the nearest control on the page. */
function useFocusAfterNotice(): (button: Opener | null) => void {
  const pressed = useRef<Opener | null>(null);
  // Every render: the notice goes a few renders after the press.
  useLayoutEffect(() => {
    const opener = pressed.current;
    if (opener === null || opener.element.isConnected) return;
    pressed.current = null;
    // The person moved on meanwhile.
    if (document.activeElement !== document.body) return;
    // A key still held must not press what gets the focus.
    spendHeldKeys();
    focusBack(opener);
  });
  return (button) => {
    pressed.current = button;
  };
}

/** The write behind the button: a mutation of `src/db`. */
interface NoticeWrite<Input, Result> {
  readonly isPending: boolean;
  readonly mutateAsync: (input: Input) => Promise<Result>;
}

export interface NoticePress<Input> {
  /** Also while the Save Tracker keeps the write. */
  readonly saving: boolean;
  /** `button`: the button in the notice, when a dialog stood between it and the press. */
  readonly press: (input: Input, button?: Opener | null) => void;
}

/**
 * The press of a button in a notice that goes once its write is done. Use it in what stays on the
 * page when the notice goes. `say` says what became of the press, also when the check of it failed
 * (`unchecked`); a failed press is said here.
 */
export function useNoticePress<Input, Result>(
  write: NoticeWrite<Input, Result>,
  say: (result: Result | { readonly kind: 'unchecked' }) => void,
): NoticePress<Input> {
  const once = useWriteOnce();
  const rememberButton = useFocusAfterNotice();
  const { kept, keep } = useKeptSave();
  const saving = write.isPending || kept;
  return {
    saving,
    press: (input, button = captureOpener()) => {
      if (saving) return;
      rememberButton(button);
      once(() => write.mutateAsync(input))
        ?.then(say)
        .catch((error: unknown) => {
          if (error instanceof UncheckedSaveError) say({ kind: 'unchecked' });
          else if (!keep(error)) toastIfNotKept(error, LOAN_ACTION_FAILED_TEXT);
        });
    },
  };
}
