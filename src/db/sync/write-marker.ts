/** Writes the epoch marker: over the marker file that is there, a new one only when there is none. */
import { ok } from '@/domain/result';
import { byCreation, EPOCH_FILE_NAME, readDriveName } from '@/domain/sync/drive-files';
import type { EpochMarker } from '@/domain/sync/epoch';

import type { DrivePort, DriveResult } from './drive-port';

export async function writeMarker(
  drive: DrivePort,
  marker: EpochMarker,
): Promise<DriveResult<void>> {
  const listed = await drive.list();
  if (!listed.ok) return listed;
  // Of several, any will do: the new epoch is above them all, so it counts.
  const there = listed.value
    .filter((file) => readDriveName(file.name)?.kind === 'epoch')
    .sort(byCreation)[0];
  const text = JSON.stringify(marker);
  const sent = there
    ? await drive.update(there.id, {}, text)
    : await drive.create(EPOCH_FILE_NAME, {}, text);
  return sent.ok ? ok(undefined) : sent;
}
