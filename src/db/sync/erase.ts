/**
 * Erase All Data: a new marker, then every other file in Drive goes, then this Device, then the
 * sign-out. The job is kept until then, and each step can be done twice with the same end.
 */
import { readDriveName } from '@/domain/sync/drive-files';
import { countingMarker, type EpochMarker, markerAfterErase } from '@/domain/sync/epoch';
import type { EraseAllResult } from '@/domain/sync/status';
import { newId } from '@/shared/lib/new-id';

import { readSyncDevice } from '../repositories/sync-device-repository';
import { getSyncState } from '../repositories/sync-state-repository';
import { savesHang } from '../save/saves-hang';
import { clearThisDevice } from '../snapshot/clear-device';
import { type ActionParts, faultResult } from './action-parts';
import type { DriveFile } from './drive-port';
import { readMarkerFile } from './read-listing';
import { jobStatement } from './restore-job';
import { createFaults, type Faults } from './sync-faults';
import { readSyncJob, type SyncJob } from './sync-job';
import type { SyncRun } from './sync-run';
import { readEpochPlace } from './upload';
import { writeMarker } from './write-marker';

export type EraseJob = Extract<SyncJob, { kind: 'erase' }>;

export interface EraseParts {
  readonly run: SyncRun;
  /** What follows the stored clear of this Device: the sign-out and the rest. */
  readonly cleared: () => void;
}

/** How often files may show up again before the job waits for the next run. */
const ROUNDS = 5;

/** The marker that counts and the file that holds it. A damaged marker file is passed over. */
async function findMarker(run: SyncRun, files: readonly DriveFile[], faults: Faults) {
  const held: { readonly file: DriveFile; readonly marker: EpochMarker }[] = [];
  for (const file of files) {
    if (readDriveName(file.name)?.kind !== 'epoch') continue;
    const read = await readMarkerFile(run.drive, file);
    if (!read.ok) {
      faults.note(read.error);
      return null;
    }
    if (read.value) held.push({ file, marker: read.value });
  }
  const marker = countingMarker(held.map((one) => one.marker));
  return { marker, file: held.find((one) => one.marker === marker)?.file };
}

/** Writes our marker above all that was read, and above this Device's own place. */
async function mark(run: SyncRun, counting: EpochMarker, restoreId: string, faults: Faults) {
  // A damaged marker may have held a higher epoch than any that can be read.
  const own = { ...(await readEpochPlace(run.client)), erasedEpoch: 0 };
  const before = countingMarker([counting, own]);
  const written = await writeMarker(run.drive, markerAfterErase(before, restoreId));
  if (!written.ok) faults.note(written.error);
  return written.ok;
}

async function removeAll(run: SyncRun, files: readonly DriveFile[], faults: Faults) {
  for (const file of files) {
    const removed = await run.drive.remove(file.id);
    if (!removed.ok) {
      faults.note(removed.error);
      return false;
    }
  }
  return true;
}

async function clearHere({ run, cleared }: EraseParts, faults: Faults): Promise<boolean> {
  // A clear behind a hanging save would be stored late: the job waits for the next run.
  if ((await savesHang(run.tracker)) || run.stopped()) return false;
  try {
    await clearThisDevice(run.tracker);
  } catch {
    // A lost answer: the job went with the data when the clear was stored.
    if ((await getSyncState(run.client, 'job')) !== null) {
      faults.failWrite();
      return false;
    }
  }
  cleared();
  return true;
}

/** True once this Device is cleared. The caller has checked that the job's account is signed in. */
export async function goOnErase(
  parts: EraseParts,
  { restoreId }: EraseJob,
  faults: Faults,
): Promise<boolean> {
  const { run } = parts;
  for (let round = 1; round <= ROUNDS; round += 1) {
    const listed = await run.drive.list();
    if (!listed.ok) {
      faults.note(listed.error);
      return false;
    }
    const found = await findMarker(run, listed.value, faults);
    if (!found) return false;
    const { marker, file } = found;
    if (!file || marker.restoreId !== restoreId) {
      if (!(await mark(run, marker, restoreId, faults))) return false;
      continue;
    }
    // The marker that counts stays; other marker files and unknown names go too.
    const others = listed.value.filter((other) => other.id !== file.id);
    // Only right after a listing with nothing else in it.
    if (others.length === 0) return clearHere(parts, faults);
    if (!(await removeAll(run, others, faults))) return false;
  }
  return false;
}

/** True when the job is stored, also when the answer of the write was lost. */
async function store(run: SyncRun, job: EraseJob): Promise<boolean> {
  if (await run.write([jobStatement(job)])) return true;
  return (await getSyncState(run.client, 'job')) === JSON.stringify(job);
}

/** The person's Erase All Data. Once the job is stored the answer is `done` or `waiting`. */
export async function eraseAll(
  { run, account }: ActionParts,
  cleared: EraseParts['cleared'],
): Promise<EraseAllResult> {
  const { tie } = await readSyncDevice(run.client);
  const accountId = account(tie)?.accountId;
  if (accountId === undefined) return { kind: 'signed-out' };
  const open = await getSyncState(run.client, 'job');
  const before = open === null ? null : readSyncJob(open);
  // Nothing is started beside a job that cannot be read, or one that waits for another account.
  if (open !== null && before === null) return { kind: 'failed' };
  if (before?.kind === 'erase' && before.accountId !== accountId) return { kind: 'busy' };
  // Drive first: when it cannot be reached, nothing is set.
  const listed = await run.drive.list();
  if (!listed.ok) {
    const { error } = listed;
    return error.fault === 'signed-out' ? { kind: 'signed-out' } : faultResult(error);
  }
  // An open Restore job is written over.
  const job: EraseJob =
    before?.kind === 'erase' ? before : { kind: 'erase', restoreId: newId(), accountId };
  // A save may have begun to hang while Drive was asked: then no job is stored.
  if (await savesHang(run.tracker)) return { kind: 'saving' };
  if (job !== before && !(await store(run, job))) return { kind: 'failed' };
  try {
    const erased = await goOnErase({ run, cleared }, job, createFaults());
    return { kind: erased ? 'done' : 'waiting' };
  } catch {
    // Begun: the next run goes on.
    return { kind: 'waiting' };
  }
}
