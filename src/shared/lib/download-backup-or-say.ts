import { toast } from 'sonner';

import { BACKUP_DOWNLOAD_FAILED_TEXT } from './common-texts';

/**
 * Runs a Backup download the person asked for; a failure says so. Resolves to whether the file was
 * downloaded. Never for a Safety Backup, whose failure must stop the restore.
 */
export async function downloadBackupOrSay(downloadBackup: () => Promise<void>): Promise<boolean> {
  try {
    await downloadBackup();
    return true;
  } catch {
    toast.error(BACKUP_DOWNLOAD_FAILED_TEXT);
    return false;
  }
}
