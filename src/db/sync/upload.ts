/** Writes this Device's data to its own file in Drive. */
import { deviceFileName, deviceFileProperties } from '@/domain/sync/drive-files';
import { type EpochPlace, standing } from '@/domain/sync/epoch';
import { deviceNow } from '@/shared/lib/device-clock';

import type { ReadClient } from '../client/db-client';
import { readSyncDevice } from '../repositories/sync-device-repository';
import {
  forgetUploaded,
  getSyncState,
  readMergeBase,
  readUploadCopy,
  setSyncStateIfRecordingStatement,
} from '../repositories/sync-state-repository';
import type { DriveError, DriveFile } from './drive-port';
import { type DriveListing, readMarker } from './read-listing';
import type { SyncRun } from './sync-run';

/** The Restore or erase this Device's data comes from. */
export async function readEpochPlace(client: ReadClient): Promise<EpochPlace> {
  const epoch = await getSyncState(client, 'epoch');
  return { epoch: Number(epoch ?? 0), restoreId: await getSyncState(client, 'restoreId') };
}

export type UploadOutcome =
  /** `fault`: the file is written, but the marker could not be read again. */
  | { readonly kind: 'uploaded'; readonly fault?: DriveError }
  /** Another Device erased meanwhile; `fault` when the file just written could not be removed. */
  | { readonly kind: 'erased'; readonly fault?: DriveError }
  /** Another Device restored meanwhile: this one is behind. */
  | { readonly kind: 'behind' }
  /** Nothing sent: the Device was cleared, or has no id. */
  | { readonly kind: 'cleared' }
  /** Sent, but not noted here: the next run merges the own file and uploads again. */
  | { readonly kind: 'not-noted' }
  | { readonly kind: 'fault'; readonly error: DriveError };

/** The data as it is now, or null when a Clear has been there. */
async function copyToUpload(client: ReadClient) {
  if (!(await readMergeBase(client)).recording) return null;
  const copy = await readUploadCopy(client);
  const { deviceId, name } = await readSyncDevice(client);
  const place = await readEpochPlace(client);
  // Looked at again: after a Clear the copy would be empty, and must not replace the file.
  if (!(await readMergeBase(client)).recording || deviceId === null) return null;
  return { ...copy, deviceId, name: name ?? '', place };
}

async function afterUpload(
  run: SyncRun,
  written: DriveFile,
  place: EpochPlace,
): Promise<UploadOutcome> {
  const listed = await run.drive.list();
  if (!listed.ok) return { kind: 'uploaded', fault: listed.error };
  const read = await readMarker(run.drive, listed.value);
  if (!read.ok) return { kind: 'uploaded', fault: read.error };
  const where = standing(place, read.value.marker);
  if (where === 'behind') return { kind: 'behind' };
  if (where !== 'erased') return { kind: 'uploaded' };
  const removed = await run.drive.remove(written.id);
  return removed.ok ? { kind: 'erased' } : { kind: 'erased', fault: removed.error };
}

export type SendOutcome =
  | Extract<UploadOutcome, { kind: 'cleared' | 'not-noted' | 'fault' }>
  | { readonly kind: 'sent'; readonly written: DriveFile; readonly place: EpochPlace };

/** The upload without the look at the marker after it, for a Restore that has yet to write one. */
export async function sendOwnFile(
  run: SyncRun,
  { own, extraOwn }: Pick<DriveListing, 'own' | 'extraOwn'>,
): Promise<SendOutcome> {
  const copy = await copyToUpload(run.client);
  if (copy === null) return { kind: 'cleared' };
  const { snapshot, place } = copy;
  const properties = deviceFileProperties({
    formatVersion: snapshot.formatVersion,
    migrations: snapshot.migrations,
    deviceName: copy.name,
    ...place,
  });
  const text = JSON.stringify(snapshot);
  const sent =
    own === null
      ? await run.drive.create(deviceFileName(copy.deviceId), properties, text)
      : await run.drive.update(own.id, properties, text);
  if (!sent.ok) return { kind: 'fault', error: sent.error };
  const { id, revision } = sent.value;
  const noted = await run.write([
    setSyncStateIfRecordingStatement('ownRevision', revision),
    setSyncStateIfRecordingStatement(`seen:${id}`, revision),
    setSyncStateIfRecordingStatement('lastUploadAt', String(deviceNow())),
    forgetUploaded(copy.seq),
  ]);
  if (!noted) return { kind: 'not-noted' };
  // Best effort: one that stays does no harm and goes after a later upload.
  for (const extra of extraOwn) await run.drive.remove(extra.id);
  return { kind: 'sent', written: sent.value, place };
}

export async function uploadOwnFile(
  run: SyncRun,
  listing: Pick<DriveListing, 'own' | 'extraOwn'>,
): Promise<UploadOutcome> {
  const sent = await sendOwnFile(run, listing);
  return sent.kind === 'sent' ? afterUpload(run, sent.written, sent.place) : sent;
}
