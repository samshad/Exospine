import { useDeviceToday } from '@/components/domain';
import { OFFLINE_TEXT, STILL_SAVING_TEXT } from '@/shared/lib/sync-texts';
import {
  BACKUP_MIME,
  OfflineRestoreError,
  parseAndVerifyBackup,
  SavingRestoreError,
  UnsavedRestoreError,
  useBackupRestore,
  useCsvExport,
  useHasAnyEntries,
  useHasAnyTaxFilings,
  useStoragePersistence,
} from '@/db';
import { err, MAX_BACKUP_BYTES, ok, type Result, UNSUPPORTED_FILE_TEXT } from '@/domain';
import { useHeldHistory } from '@/shared/hooks/use-discard-blocker';
import { useWriteOnce } from '@/shared/hooks/use-write-once';
import { downloadBackupOrSay } from '@/shared/lib/download-backup-or-say';
import { downloadCsvFrom } from '@/shared/lib/download-csv-from';
import { downloadTextFile } from '@/shared/lib/download-text-file';
import { guardSecondPress } from '@/shared/lib/second-press';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { restoredText } from '../model/restored-text';
import { forgetImportToast } from './held-imports';
import { setRestoreNotice, useRestoreNotice } from './restore-notice';
import { type ClearDeviceDialogState, useClearDeviceDialog } from './use-clear-device-dialog';

export interface PendingRestoreFile {
  readonly fileName: string;
  readonly rawText: string;
  readonly byteLength: number;
}

function formatRestoreError(message: string): string {
  return message === UNSUPPORTED_FILE_TEXT
    ? UNSUPPORTED_FILE_TEXT
    : `Couldn't restore backup: ${message}`;
}

/** The line of a Restore that did not start and keeps its file; null for any other failure. */
function notStartedText(error: unknown): string | null {
  if (error instanceof SavingRestoreError) return STILL_SAVING_TEXT;
  if (error instanceof OfflineRestoreError) return OFFLINE_TEXT;
  return error instanceof UnsavedRestoreError ? formatRestoreError(error.message) : null;
}

async function validateBackupFile(file: File): Promise<Result<PendingRestoreFile, string>> {
  if (file.size > MAX_BACKUP_BYTES) {
    return err('file is larger than 100 MB');
  }
  let rawText: string;
  try {
    rawText = await file.text();
  } catch {
    return err('the file could not be read. Choose it again.');
  }
  const verified = await parseAndVerifyBackup(rawText, file.size);
  if (!verified.ok) return err(verified.error.message);
  return ok({ fileName: file.name, rawText, byteLength: file.size });
}

export interface DataBackupState extends ClearDeviceDialogState {
  readonly isExporting: boolean;
  readonly isExportingBackup: boolean;
  readonly isRestoring: boolean;
  /** The Device holds an Entry or a Tax Filing, so a restore offers a Safety Backup. */
  readonly hasEntries: boolean;
  readonly onExportFullLedger: () => void;
  readonly onDownloadBackup: () => void;
  readonly onSelectBackupFile: (file: File) => void;
  readonly onCancelRestore: () => void;
  readonly onConfirmRestore: (safetyBackup: boolean) => void;
  readonly pendingRestore: PendingRestoreFile | null;
  readonly restoreError: string | null;
  readonly restoreSuccess: string | null;
  readonly showPersistenceBanner: boolean;
  readonly isPersistencePending: boolean;
  readonly onRequestPersistence: () => void;
}

/** Container hook for `/settings/data-backup`: Backup/Restore, CSV export, storage and clearing. */
export function useDataBackup(onResetBookScope?: () => void): DataBackupState {
  const { isExporting, exportAll } = useCsvExport();
  const {
    isExporting: isExportingBackup,
    downloadBackup,
    restoreBackup,
  } = useBackupRestore(onResetBookScope ? { onResetBookScope } : undefined);
  const { data: hasAnyEntries } = useHasAnyEntries();
  const { data: hasAnyTaxFilings } = useHasAnyTaxFilings();
  const { persisted, supported, isPending, requestPersistence } = useStoragePersistence();
  const today = useDeviceToday();
  const [pendingRestore, setPendingRestore] = useState<PendingRestoreFile | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const restoreSuccess = useRestoreNotice();

  const confirmed = useRef(false);
  // Guards once, when a confirmed dialog goes: at the end of the restore or, earlier, when reading
  // the whole app again takes this page away. Later, the last press may be a wanted one.
  useLayoutEffect(
    () => () => {
      if (confirmed.current) guardSecondPress();
      confirmed.current = false;
    },
    [pendingRestore],
  );

  const hasEntries = hasAnyEntries === true || hasAnyTaxFilings === true;

  const onExportFullLedger = useCallback(() => {
    // No text for an empty ledger: it still gives a file.
    void downloadCsvFrom(exportAll, `exospine_ledger_${today}.csv`);
  }, [exportAll, today]);

  const onDownloadBackup = useCallback(() => {
    void downloadBackupOrSay(downloadBackup);
  }, [downloadBackup]);

  const onSelectBackupFile = useCallback((file: File) => {
    setRestoreError(null);
    setRestoreNotice(null);
    void validateBackupFile(file).then((result) => {
      if (!result.ok) {
        const message = formatRestoreError(result.error);
        setRestoreError(message);
        toast.error(message);
        return;
      }
      setPendingRestore(result.value);
    });
  }, []);

  const onCancelRestore = useCallback(() => {
    setPendingRestore(null);
  }, []);

  const restoreOnce = useWriteOnce();
  // Set at the press: a save made after Back could book again what the file brings (#706).
  const restoring = useRef(false);
  const clearDevice = useClearDeviceDialog(onResetBookScope);
  // One blocker for the page: it holds Back for a restore and for a clear.
  useHeldHistory(() => restoring.current || clearDevice.isClearRunning());
  const onConfirmRestore = useCallback(
    (safetyBackup: boolean) => {
      if (!pendingRestore) return;
      void restoreOnce(() => {
        confirmed.current = true;
        restoring.current = true;
        setRestoreError(null);
        return restoreBackup
          .mutateAsync({
            rawText: pendingRestore.rawText,
            byteLength: pendingRestore.byteLength,
            safetyBackup,
            downloadSafetyBackup: (filename, content) => {
              downloadTextFile(filename, content, BACKUP_MIME);
            },
          })
          .finally(() => {
            restoring.current = false;
          });
      })
        ?.then((result) => {
          const message = restoredText(result.repairedCount);
          setPendingRestore(null);
          setRestoreNotice(message);
          forgetImportToast();
          toast.success(message);
        })
        .catch((error: unknown) => {
          const notStarted = notStartedText(error);
          if (notStarted !== null) {
            // The dialog stays with its file, and shows the line itself: no toast.
            confirmed.current = false;
            setRestoreError(notStarted);
            return;
          }
          setPendingRestore(null);
          const raw = error instanceof Error ? error.message : 'Restore failed.';
          const message = formatRestoreError(raw);
          setRestoreError(message);
          toast.error(message);
        });
    },
    [pendingRestore, restoreBackup, restoreOnce],
  );

  const onRequestPersistence = useCallback(() => {
    void requestPersistence();
  }, [requestPersistence]);

  return {
    ...clearDevice,
    isExporting,
    isExportingBackup,
    isRestoring: restoreBackup.isPending,
    hasEntries,
    onExportFullLedger,
    onDownloadBackup,
    onSelectBackupFile,
    onCancelRestore,
    onConfirmRestore,
    pendingRestore,
    restoreError,
    restoreSuccess,
    showPersistenceBanner: supported && persisted === false,
    isPersistencePending: isPending,
    onRequestPersistence,
  };
}
