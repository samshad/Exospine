/** One Device file from Drive, checked whole before anything is planned with it. */
import { type DeviceFile, readDeviceFile } from '@/domain/sync/device-file';

import { MIGRATIONS } from '../schema/migrations';
import { computeBackupChecksum } from '../snapshot/export-snapshot';
import type { DriveError, DriveFile, DrivePort } from './drive-port';

/**
 * A larger file is not downloaded and counts as damaged. An Entry row is about 1,000 bytes in
 * Backup v1 JSON; 40 a day for 20 years are 292,000 rows, about 300 MB. A browser holds a
 * string of a little over 500 million characters, and a text is never longer than its bytes.
 */
export const MAX_DEVICE_FILE_BYTES = 500_000_000;

/** `device` is the name the file carries. */
export type DeviceFileResult =
  | { readonly kind: 'ok'; readonly device: string; readonly file: DeviceFile }
  | {
      readonly kind: 'newer';
      readonly device: string;
      readonly found: number;
      readonly supported: number;
    }
  | { readonly kind: 'damaged'; readonly device: string }
  | { readonly kind: 'fault'; readonly device: string; readonly error: DriveError };

export async function readDriveDeviceFile(
  drive: DrivePort,
  listed: DriveFile,
): Promise<DeviceFileResult> {
  const device = listed.properties.deviceName ?? '';
  if (listed.size > MAX_DEVICE_FILE_BYTES) return { kind: 'damaged', device };
  const downloaded = await drive.download(listed.id);
  if (!downloaded.ok) return { kind: 'fault', device, error: downloaded.error };
  const read = readDeviceFile(
    downloaded.value,
    MIGRATIONS.map((migration) => migration.id),
  );
  // Before the checksum: a newer format may count it another way.
  if (read.kind === 'newer') {
    return { kind: 'newer', device, found: read.found, supported: read.supported };
  }
  if (read.kind === 'damaged') return { kind: 'damaged', device };
  const sum = await computeBackupChecksum(read.signed);
  return sum === read.checksum
    ? { kind: 'ok', device, file: read.file }
    : { kind: 'damaged', device };
}
