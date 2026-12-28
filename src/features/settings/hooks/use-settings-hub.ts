import { useBudgetTotalDisplay } from '@/db/budgets';
import { useGoalTotalDisplay } from '@/db/goals';
import {
  AnswerLostError,
  StoppedTabClearError,
  useAutoAddTitles,
  useBackupRestore,
  useClearDevice,
  useSetAutoAddTitles,
  useStoragePersistence,
} from '@/db';
import { useWriteOnce } from '@/shared/hooks/use-write-once';
import { APP_VERSION } from '@/shared/lib/app-version';
import { COPY_FAILED_TEXT, copyText } from '@/shared/lib/copy-text';
import { downloadBackupOrSay } from '@/shared/lib/download-backup-or-say';
import {
  CLEAR_ANSWER_LOST_TEXT,
  CLEAR_FAILED_TEXT,
  OTHER_TAB_TEXT,
} from '@/shared/lib/restore-clear-texts';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { guardSecondPress } from '@/shared/lib/second-press';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import { displayForSwitch, goalDisplayForSwitch, isSpentDisplay } from '../model/settings-plan';
import type { ScheduledSettingsState } from '../model/scheduled-settings';
import type { SettingsTaxState } from '../model/settings-tax';
import { forgetImportToast } from './held-imports';
import { useSavedFlash, useScheduledSettings } from './use-scheduled-settings';
import { useSettingsTax } from './use-settings-tax';

/** What a Clear This Device that did not save says. */
function clearFailureText(error: unknown): string {
  if (error instanceof AnswerLostError) return CLEAR_ANSWER_LOST_TEXT;
  return error instanceof StoppedTabClearError ? OTHER_TAB_TEXT : CLEAR_FAILED_TEXT;
}

export interface UseSettingsHubOptions {
  readonly onResetBookScope?: (() => void) | undefined;
}

export interface SettingsHubState {
  readonly tax: SettingsTaxState;
  readonly autoAddTitles: boolean;
  readonly isAutoAddPending: boolean;
  readonly scheduled: ScheduledSettingsState;
  readonly justSavedAutoAdd: boolean;
  readonly persisted: boolean | null;
  readonly budgetTotalSpent: boolean;
  readonly justSavedBudgetTotal: boolean;
  readonly onToggleBudgetTotal: (next: boolean) => void;
  readonly goalTotalSaved: boolean;
  readonly justSavedGoalTotal: boolean;
  readonly onToggleGoalTotal: (next: boolean) => void;
  readonly clearDialogOpen: boolean;
  readonly isClearing: boolean;
  /** Asked at each press of Back, as `isClearing` comes a moment after the press. */
  readonly isClearRunning: () => boolean;
  readonly isExportingBackup: boolean;
  readonly onDownloadBackup: () => void;
  readonly version: string;
  readonly onCopyVersion: () => void;
  readonly onToggleAutoAddTitles: (next: boolean) => void;
  readonly onOpenClearDialog: () => void;
  readonly onClearDialogOpenChange: (open: boolean) => void;
  readonly onConfirmClearDevice: () => void;
}

/** Container hook for `/settings`: auto-add titles, storage persistence, and Clear This Device. */
export function useSettingsHub({ onResetBookScope }: UseSettingsHubOptions): SettingsHubState {
  const navigate = useNavigate();
  const autoAddQuery = useAutoAddTitles();
  const setAutoAddMutation = useSetAutoAddTitles();
  const scheduled = useScheduledSettings();
  const { persisted, supported } = useStoragePersistence();
  const { isExporting: isExportingBackup, downloadBackup } = useBackupRestore();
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

  const [display, setDisplay] = useBudgetTotalDisplay();
  const [goalDisplay, setGoalDisplay] = useGoalTotalDisplay();
  const [savedPlan, flashSavedPlan] = useSavedFlash<'budget' | 'goal'>();
  /** A Plan card switch: write the display it stands for, then flash that row's "Saved". */
  const planToggle =
    <T>(
      write: (display: T) => Promise<void>,
      toDisplay: (on: boolean) => T,
      row: 'budget' | 'goal',
    ) =>
    (next: boolean) => {
      void write(toDisplay(next)).then(() => {
        flashSavedPlan(row);
      });
    };

  const [clearDialogOpen, setClearDialogOpen] = useState(false);
  const [savedAutoAdd, flashSavedAutoAdd] = useSavedFlash<'autoAdd'>();

  const onToggleAutoAddTitles = (next: boolean) => {
    if (setAutoAddMutation.isPending) return;
    void setAutoAddMutation.mutateAsync(next).then(() => {
      flashSavedAutoAdd('autoAdd');
    });
  };

  const clearOnce = useWriteOnce();
  // Read by the page, which holds Back while the Device is being cleared.
  const clearing = useRef(false);
  const onConfirmClearDevice = () => {
    if (clearDeviceMutation.isPending) return;
    // A failed clear keeps the dialog open, to be pressed again.
    void clearOnce(() => {
      clearing.current = true;
      return clearDeviceMutation.mutateAsync().finally(() => {
        clearing.current = false;
      });
    })?.then(
      () => {
        setClearDialogOpen(false);
        forgetImportToast();
      },
      (error: unknown) => {
        toastIfNotKept(error, clearFailureText(error));
      },
    );
  };

  const tax = useSettingsTax();

  return {
    tax,
    autoAddTitles: autoAddQuery.data ?? true,
    isAutoAddPending: autoAddQuery.isPending || setAutoAddMutation.isPending,
    justSavedAutoAdd: savedAutoAdd !== null,
    scheduled,
    persisted: supported ? persisted : false,
    budgetTotalSpent: isSpentDisplay(display),
    justSavedBudgetTotal: savedPlan === 'budget',
    onToggleBudgetTotal: planToggle(setDisplay, displayForSwitch, 'budget'),
    goalTotalSaved: goalDisplay === 'saved',
    justSavedGoalTotal: savedPlan === 'goal',
    onToggleGoalTotal: planToggle(setGoalDisplay, goalDisplayForSwitch, 'goal'),
    clearDialogOpen,
    isClearing: clearDeviceMutation.isPending,
    isClearRunning: () => clearing.current,
    isExportingBackup,
    onDownloadBackup: () => {
      void downloadBackupOrSay(downloadBackup);
    },
    version: APP_VERSION,
    onCopyVersion: () => {
      void copyText(APP_VERSION).then((ok) => {
        if (ok) toast(`Copied ${APP_VERSION}`);
        else toast.error(COPY_FAILED_TEXT);
      });
    },
    onToggleAutoAddTitles,
    onOpenClearDialog: () => {
      setClearDialogOpen(true);
    },
    onClearDialogOpenChange: (open: boolean) => {
      if (clearDeviceMutation.isPending) return;
      setClearDialogOpen(open);
    },
    onConfirmClearDevice,
  };
}
