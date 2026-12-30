/** The Device files of the marker's own place, downloaded and checked. */
import type { NamedFile } from '@/domain/sync/currency-merge';
import { type EpochMarker, isSamePlace } from '@/domain/sync/epoch';

import type { DriveError, DriveFile } from './drive-port';
import { readDriveDeviceFile } from './read-device-file';
import type { DriveListing } from './read-listing';
import type { SyncRun } from './sync-run';

interface Seen {
  readonly id: string;
  readonly revision: string;
}

export interface Read {
  readonly files: readonly NamedFile[];
  readonly seen: readonly Seen[];
  /** The names of the Devices whose file is damaged. */
  readonly damaged: readonly string[];
  /** A file that could not be fetched; the others are merged all the same. */
  readonly fault?: DriveError;
  /** A file of this Device was not fetched: an upload now would write over it unmerged. */
  readonly ownUnread: boolean;
}

/** A file from a newer version of the app, and the Device that wrote it. */
export interface NewerFile {
  readonly kind: 'newer';
  readonly found: number;
  readonly supported: number;
  readonly device: string;
}

/** What stops the reading of them all. */
export type Unreadable =
  | NewerFile
  /** A Drive fault that stops every request. */
  | { readonly kind: 'fault'; readonly error: DriveError };

/** Only Device files with the marker's own `epoch` and `restoreId` are merged. */
export const isOfPlace = ({ properties }: DriveFile, marker: EpochMarker): boolean =>
  isSamePlace(
    { epoch: Number(properties.epoch ?? 0), restoreId: properties.restoreId ?? null },
    marker,
  );

/** One content of a file: what was found in it stays true. */
const contentKey = ({ id, revision }: DriveFile): string => `${id} ${revision}`;

export async function readFiles(
  run: SyncRun,
  listed: readonly DriveFile[],
  { own, extraOwn }: DriveListing,
): Promise<Read | Unreadable> {
  const files: NamedFile[] = [];
  const seen: Seen[] = [];
  const damaged: string[] = [];
  let fault: DriveError | undefined;
  let ownUnread = false;
  const ownIds = new Set([own, ...extraOwn].map((file) => file?.id));
  // Before any download: a newer file stops them all, so those ahead of it are not loaded either.
  for (const file of listed) {
    const newer = run.newerFiles.get(contentKey(file));
    if (newer) return newer;
  }
  for (const file of listed) {
    // The same content again is not loaded again, and is still named.
    const key = contentKey(file);
    const known = run.damagedFiles.get(key);
    if (known !== undefined) {
      damaged.push(known);
      continue;
    }
    const read = await readDriveDeviceFile(run.drive, file);
    if (read.kind === 'newer') {
      const { found, supported, device } = read;
      const newer: NewerFile = { kind: 'newer', found, supported, device };
      run.newerFiles.set(key, newer);
      return newer;
    }
    if (read.kind === 'damaged') {
      run.damagedFiles.set(key, read.device);
      damaged.push(read.device);
    } else if (read.kind === 'ok') {
      files.push({ ...read.file, device: read.device });
      seen.push({ id: file.id, revision: file.revision });
    } else if (['offline', 'signed-out', 'busy'].includes(read.error.fault)) {
      return { kind: 'fault', error: read.error };
    } else if (read.error.fault !== 'gone') {
      fault = read.error;
      ownUnread ||= ownIds.has(file.id);
    }
  }
  return { files, seen, damaged, ownUnread, ...(fault && { fault }) };
}

export type UsableFiles =
  | ({ readonly kind: 'usable' } & Read)
  | Unreadable
  /** There is no file of the marker's place. */
  | { readonly kind: 'missing' }
  /** Every one of them is damaged. */
  | { readonly kind: 'damaged'; readonly damaged: readonly string[] };

/**
 * What Drive's data may replace this Device's with: at least one file read whole, and none from a
 * newer version.
 */
export async function usableFiles(run: SyncRun, listing: DriveListing): Promise<UsableFiles> {
  const listed = listing.deviceFiles.filter((file) => isOfPlace(file, listing.marker));
  if (listed.length === 0) return { kind: 'missing' };
  const read = await readFiles(run, listed, listing);
  if ('kind' in read) return read;
  if (read.files.length > 0) return { kind: 'usable', ...read };
  if (read.fault) return { kind: 'fault', error: read.fault };
  // Files that went between the listing and the download count as none.
  return read.damaged.length > 0 ? { kind: 'damaged', damaged: read.damaged } : { kind: 'missing' };
}
