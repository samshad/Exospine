/** A Safety Backup from Drive, as the file that Restore on any Device reads. */
import { parseCivilDate } from '@/domain/dates/civil-date';
import { backupFilename } from '@/domain/snapshot/backup-schema';
import { readDriveName } from '@/domain/sync/drive-files';
import type { SafetyDownloadResult } from '@/domain/sync/status';

import { readSyncDevice } from '../repositories/sync-device-repository';
import { type ActionParts, faultResult } from './action-parts';

export async function readSafetyDownload(
  { run, account }: ActionParts,
  safetyId: string,
): Promise<SafetyDownloadResult> {
  const { tie } = await readSyncDevice(run.client);
  if (account(tie) === null) return { kind: 'stopped' };
  const listed = await run.drive.list();
  if (!listed.ok) return faultResult(listed.error);
  // Only a Safety Backup is handed out, whatever id is asked for.
  const file = listed.value.find(
    ({ id, name }) => id === safetyId && readDriveName(name)?.kind === 'safety-backup',
  );
  if (!file) return { kind: 'missing' };
  const day = parseCivilDate(file.properties.localDate ?? '');
  if (!day.ok) return { kind: 'failed' };
  const text = await run.drive.download(file.id);
  if (!text.ok) {
    return text.error.fault === 'gone' ? { kind: 'missing' } : faultResult(text.error);
  }
  return { kind: 'done', filename: backupFilename('safety-backup', day.value), text: text.value };
}
