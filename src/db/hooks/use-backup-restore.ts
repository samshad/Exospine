import { type BackupEnvelope, backupFilename, millisToStored, todayIn, utcMillis } from '@/domain';
import { deviceTimeZone } from '@/shared/lib/device-clock';
import { downloadTextFile } from '@/shared/lib/download-text-file';
import { useMutation, type UseMutationResult, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import {
  type RestoreBackupError,
  type RestoreBackupInput,
  type RestoreBackupResult,
  restoreBackupSnapshot,
} from '../snapshot/restore-snapshot';
import { SYNC_ACTION_KEY } from '../sync/write-gate';
import { backupRestored } from './backup-restored';
import { useDatabase } from './database-context';
import { useSetDevicePreference } from './use-device-preference';

/** The MIME type of a downloaded Backup file. */
export const BACKUP_MIME = 'application/json;charset=utf-8';

export interface ExportBackupResult {
  readonly filename: string;
  readonly json: string;
  readonly envelope: BackupEnvelope;
}

export interface UseBackupRestoreOptions {
  readonly onResetBookScope?: () => void;
}

/** The Restore did not start: changes are unsaved. The file is good, so it can be tried again. */
export class UnsavedRestoreError extends Error {}

/** The Restore did not start: a save got no answer in 10 s. */
export class SavingRestoreError extends Error {}

/** The Restore of a tied Device did not start: there is no connection. */
export class OfflineRestoreError extends Error {}

function restoreError({ code, message }: RestoreBackupError): Error {
  if (code === 'unsaved-changes') return new UnsavedRestoreError(message);
  if (code === 'saving') return new SavingRestoreError(message);
  if (code === 'offline') return new OfflineRestoreError(message);
  return new Error(message);
}

export interface BackupRestoreHandle {
  readonly isExporting: boolean;
  readonly exportBackup: () => Promise<ExportBackupResult>;
  /**
   * The one export-and-download path (Data & Backup and the Backup Reminder); records the time.
   * Safety Backups never call it.
   */
  readonly downloadBackup: () => Promise<void>;
  readonly restoreBackup: UseMutationResult<RestoreBackupResult, Error, RestoreBackupInput>;
}

/** Provides full v1 Backup export and atomic Restore with query-cache and Book-scope reset. */
export function useBackupRestore(options?: UseBackupRestoreOptions): BackupRestoreHandle {
  const database = useDatabase();
  const queryClient = useQueryClient();
  const setPreference = useSetDevicePreference();
  const [isExporting, setIsExporting] = useState(false);

  const exportBackup = useCallback(async (): Promise<ExportBackupResult> => {
    setIsExporting(true);
    try {
      const envelope = await buildBackupSnapshot(database.client);
      const date = todayIn(utcMillis(envelope.exportedAt), deviceTimeZone());
      return {
        filename: backupFilename('backup', date),
        json: JSON.stringify(envelope),
        envelope,
      };
    } finally {
      setIsExporting(false);
    }
  }, [database.client]);

  const { mutateAsync: savePreference } = setPreference;
  const downloadBackup = useCallback(async (): Promise<void> => {
    const { filename, json, envelope } = await exportBackup();
    downloadTextFile(filename, json, BACKUP_MIME);
    // The file is already downloaded: a failed preference write stays quiet (the save queue retries it).
    await savePreference({
      key: 'lastBackupAt',
      value: millisToStored(utcMillis(envelope.exportedAt)),
    }).catch(() => undefined);
  }, [exportBackup, savePreference]);

  const restoreBackup = useMutation<RestoreBackupResult, Error, RestoreBackupInput>({
    mutationKey: SYNC_ACTION_KEY,
    mutationFn: async (input) => {
      const result = await restoreBackupSnapshot(database, input);
      if (!result.ok) throw restoreError(result.error);
      return result.value;
    },
    onSuccess: async () => {
      // Before anything reads the restored data.
      backupRestored(database.client);
      await queryClient.resetQueries();
      options?.onResetBookScope?.();
    },
  });

  return { isExporting, exportBackup, downloadBackup, restoreBackup };
}
