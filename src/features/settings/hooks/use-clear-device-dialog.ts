import { STILL_SAVING_TEXT } from '@/shared/lib/sync-texts';
import {
  AnswerLostError,
  ClearSafetyBackupError,
  SavingClearError,
  StoppedTabClearError,
  useClearDevice,
  useSyncStatus,
} from '@/db';
import { useWriteOnce } from '@/shared/hooks/use-write-once';
import {
  CLEAR_ANSWER_LOST_TEXT,
  CLEAR_FAILED_TEXT,
  OTHER_TAB_TEXT,
} from '@/shared/lib/restore-clear-texts';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { guardSecondPress } from '@/shared/lib/second-press';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { forgetImportToast } from './held-imports';

/** What a Clear This Device that did not save says. */
function clearFailureText(error: unknown): string {
  if (error instanceof SavingClearError) return STILL_SAVING_TEXT;
  if (error instanceof AnswerLostError) return CLEAR_ANSWER_LOST_TEXT;
  return error instanceof StoppedTabClearError ? OTHER_TAB_TEXT : CLEAR_FAILED_TEXT;
}

export interface ClearDeviceDialogState {
  readonly clearDialogOpen: boolean;
  readonly isClearing: boolean;
  /** Asked at each press of Back, as `isClearing` comes a moment after the press. */
  readonly isClearRunning: () => boolean;
  readonly onOpenClearDialog: () => void;
  readonly onClearDialogOpenChange: (open: boolean) => void;
  readonly onConfirmClearDevice: () => void;
  /** No Safety Backup could be saved and nothing was cleared: the box asks what to do. */
  readonly askWithoutCopy: boolean;
  /** The yes to that question, and nothing else. */
  readonly onConfirmWithoutCopy: () => void;
  /** An Erase All Data is not done: a Clear drops it, and files not deleted yet stay in Drive. */
  readonly filesStayInDrive: boolean;
}

/** Container hook for the Clear This Device box, on each page that draws it. */
export function useClearDeviceDialog(
  onResetBookScope: (() => void) | undefined,
): ClearDeviceDialogState {
  const navigate = useNavigate();
  const clearDeviceMutation = useClearDevice({
    onResetBookScope: () => {
      // Runs just before the welcome page replaces this screen, which is before the clear resolves.
      // Not again once it resolves: the last press may then be a wanted one on the welcome page.
      guardSecondPress();
      onResetBookScope?.();
      // The first run then ends on Overview; going Back does not lead here again.
      void navigate('/', { replace: true });
    },
  });

  const [clearDialogOpen, setClearDialogOpen] = useState(false);
  const [askWithoutCopy, setAskWithoutCopy] = useState(false);
  const filesStayInDrive = useSyncStatus().job === 'erase';
  const clearOnce = useWriteOnce();
  // Read by the page, which holds Back while the Device is being cleared.
  const clearing = useRef(false);
  const clear = (input?: { readonly withoutSafetyBackup: true }) => {
    if (clearDeviceMutation.isPending) return;
    // A failed clear keeps the dialog open, to be pressed again.
    void clearOnce(() => {
      clearing.current = true;
      return clearDeviceMutation.mutateAsync(input).finally(() => {
        clearing.current = false;
      });
    })?.then(
      () => {
        setClearDialogOpen(false);
        forgetImportToast();
      },
      (error: unknown) => {
        if (error instanceof ClearSafetyBackupError) {
          // The question takes the button's place: the same press must not answer it.
          guardSecondPress();
          setAskWithoutCopy(true);
          return;
        }
        if (error instanceof SavingClearError && input?.withoutSafetyBackup) {
          // Back to the plain Clear, which tries the copy again. The button changes under the press.
          guardSecondPress();
          setAskWithoutCopy(false);
        }
        toastIfNotKept(error, clearFailureText(error));
      },
    );
  };

  return {
    clearDialogOpen,
    isClearing: clearDeviceMutation.isPending,
    isClearRunning: () => clearing.current,
    onOpenClearDialog: () => {
      setAskWithoutCopy(false);
      setClearDialogOpen(true);
    },
    onClearDialogOpenChange: (open: boolean) => {
      if (clearDeviceMutation.isPending) return;
      setClearDialogOpen(open);
      setAskWithoutCopy(false);
    },
    onConfirmClearDevice: () => {
      clear();
    },
    askWithoutCopy,
    onConfirmWithoutCopy: () => {
      clear({ withoutSafetyBackup: true });
    },
    filesStayInDrive,
  };
}
