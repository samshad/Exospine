import { useBudgetTotalDisplay } from '@/db/budgets';
import { useGoalTotalDisplay } from '@/db/goals';
import {
  useAutoAddTitles,
  useBackupRestore,
  useSetAutoAddTitles,
  useStoragePersistence,
} from '@/db';
import { VERSION_AND_BUILD } from '@/shared/lib/app-version';
import { COPY_FAILED_TEXT, copyText } from '@/shared/lib/copy-text';
import { downloadBackupOrSay } from '@/shared/lib/download-backup-or-say';
import { toast } from 'sonner';

import { displayForSwitch, goalDisplayForSwitch, isSpentDisplay } from '../model/settings-plan';
import type { ScheduledSettingsState } from '../model/scheduled-settings';
import type { SettingsTaxState } from '../model/settings-tax';
import { type ClearDeviceDialogState, useClearDeviceDialog } from './use-clear-device-dialog';
import { useSavedFlash, useScheduledSettings } from './use-scheduled-settings';
import { useSettingsTax } from './use-settings-tax';

export interface UseSettingsHubOptions {
  readonly onResetBookScope?: (() => void) | undefined;
}

export interface SettingsHubState extends ClearDeviceDialogState {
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
  readonly isExportingBackup: boolean;
  readonly onDownloadBackup: () => void;
  readonly version: string;
  readonly onCopyVersion: () => void;
  readonly onToggleAutoAddTitles: (next: boolean) => void;
}

/** Container hook for `/settings`: auto-add titles, storage persistence, and Clear This Device. */
export function useSettingsHub({ onResetBookScope }: UseSettingsHubOptions): SettingsHubState {
  const autoAddQuery = useAutoAddTitles();
  const setAutoAddMutation = useSetAutoAddTitles();
  const scheduled = useScheduledSettings();
  const { persisted, supported } = useStoragePersistence();
  const { isExporting: isExportingBackup, downloadBackup } = useBackupRestore();
  const clearDevice = useClearDeviceDialog(onResetBookScope);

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

  const [savedAutoAdd, flashSavedAutoAdd] = useSavedFlash<'autoAdd'>();

  const onToggleAutoAddTitles = (next: boolean) => {
    if (setAutoAddMutation.isPending) return;
    void setAutoAddMutation.mutateAsync(next).then(() => {
      flashSavedAutoAdd('autoAdd');
    });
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
    ...clearDevice,
    isExportingBackup,
    onDownloadBackup: () => {
      void downloadBackupOrSay(downloadBackup);
    },
    version: VERSION_AND_BUILD,
    onCopyVersion: () => {
      void copyText(VERSION_AND_BUILD).then((ok) => {
        if (ok) toast(`Copied ${VERSION_AND_BUILD}`);
        else toast.error(COPY_FAILED_TEXT);
      });
    },
    onToggleAutoAddTitles,
  };
}
