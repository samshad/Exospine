/** What the files in Drive are to this Device. Names that are not ours are passed over. */
import { err, ok } from '@/domain/result';
import { byCreation, readDriveName } from '@/domain/sync/drive-files';
import { countingMarker, type EpochMarker, readEpochMarker } from '@/domain/sync/epoch';

import type { DriveFile, DrivePort, DriveResult } from './drive-port';

export interface DriveListing {
  /** `NO_EPOCH_MARKER` when Drive has none. */
  readonly marker: EpochMarker;
  readonly hasMarker: boolean;
  /** This Device was removed on another. */
  readonly removed: boolean;
  /** Every Device file, this Device's own ones too. */
  readonly deviceFiles: readonly DriveFile[];
  /** The one created first counts; null when there is none. */
  readonly own: DriveFile | null;
  /** Further files under this Device's name, to remove after its next good upload. */
  readonly extraOwn: readonly DriveFile[];
}

/** Null: the file is downloaded and cannot be read. A failed download is a fault. */
export async function readMarkerFile(
  drive: DrivePort,
  file: DriveFile,
): Promise<DriveResult<EpochMarker | null>> {
  const downloaded = await drive.download(file.id);
  if (downloaded.ok) return ok(readEpochMarker(downloaded.value));
  // `gone` too: the file was listed, so the next run must look again.
  const { error } = downloaded;
  return err(error.fault === 'gone' ? { fault: 'failed' } : error);
}

/**
 * The marker that counts among the listed files. A marker file that is there and cannot be read is
 * a fault, never "no marker": else an erase or a Restore would be missed.
 */
export async function readMarker(
  drive: DrivePort,
  files: readonly DriveFile[],
): Promise<DriveResult<{ marker: EpochMarker; hasMarker: boolean }>> {
  const markers: EpochMarker[] = [];
  for (const file of files) {
    if (readDriveName(file.name)?.kind !== 'epoch') continue;
    const read = await readMarkerFile(drive, file);
    if (!read.ok) return read;
    if (read.value === null) return err({ fault: 'failed' });
    markers.push(read.value);
  }
  return ok({ marker: countingMarker(markers), hasMarker: markers.length > 0 });
}

/** `deviceId` is null for a Device that never joined: no file is its own. */
export async function readListing(
  drive: DrivePort,
  deviceId: string | null,
): Promise<DriveResult<DriveListing>> {
  const listed = await drive.list();
  if (!listed.ok) return listed;
  const marker = await readMarker(drive, listed.value);
  if (!marker.ok) return marker;
  const named = listed.value.map((file) => ({ file, name: readDriveName(file.name) }));
  const deviceFiles = named.flatMap(({ file, name }) => (name?.kind === 'device' ? [file] : []));
  const mine = named
    .flatMap(({ file, name }) =>
      name?.kind === 'device' && name.deviceId === deviceId ? [file] : [],
    )
    .sort(byCreation);
  return ok({
    ...marker.value,
    removed: named.some(({ name }) => name?.kind === 'removed' && name.deviceId === deviceId),
    deviceFiles,
    own: mine[0] ?? null,
    extraOwn: mine.slice(1),
  });
}
