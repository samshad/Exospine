/**
 * What is left of a tied Restore after its write (ADR 0066): the own file at the new place, then
 * the marker. Each step can be done twice with the same end, so a cut goes on from the start.
 */
import { type EpochMarker, isSamePlace, markerAfterRestore } from '@/domain/sync/epoch';

import type { Statement } from '../client/db-client';
import { readSyncDevice } from '../repositories/sync-device-repository';
import {
  deleteSyncStateStatement,
  FAIL_IF_NOT_RECORDING,
  setSyncStateStatement,
} from '../repositories/sync-state-repository';
import { placeStatements } from './first-upload';
import { type DriveListing, readListing } from './read-listing';
import type { Faults } from './sync-faults';
import type { SyncFindings } from './sync-status';
import type { SyncJob } from './sync-job';
import type { SyncRun } from './sync-run';
import { sendOwnFile } from './upload';
import { writeMarker } from './write-marker';

export type RestoreJob = Extract<SyncJob, { kind: 'restore' }>;

export interface JobParts {
  readonly run: SyncRun;
  readonly findings: SyncFindings;
  /** Tells the screens that the findings changed. */
  readonly changed: () => Promise<void>;
}

/** How often another Restore may get in first before the job waits for the next run. */
const ROUNDS = 3;

export const jobStatement = (job: SyncJob): Statement =>
  setSyncStateStatement('job', JSON.stringify(job));

/** A Clear takes the job with it, and nothing may be written back after one. */
async function note(run: SyncRun, faults: Faults, statements: Statement[]): Promise<boolean> {
  const written = await run.write([FAIL_IF_NOT_RECORDING, ...statements]);
  if (!written) faults.failWrite();
  return written;
}

async function list(run: SyncRun, faults: Faults): Promise<DriveListing | null> {
  const { deviceId } = await readSyncDevice(run.client);
  const listed = await readListing(run.drive, deviceId);
  if (listed.ok) return listed.value;
  faults.note(listed.error);
  return null;
}

async function send(parts: JobParts, listing: DriveListing, faults: Faults): Promise<boolean> {
  parts.findings.uploading = true;
  await parts.changed();
  try {
    const sent = await sendOwnFile(parts.run, listing);
    if (sent.kind === 'fault') faults.note(sent.error);
    // `cleared` or `not-noted`: the next run looks again.
    return sent.kind === 'sent';
  } finally {
    parts.findings.uploading = false;
  }
}

/** An erase got in: what was restored stays on this Device only, and the next run says so. */
async function keepHere(
  run: SyncRun,
  faults: Faults,
  before: EpochMarker,
  { own, extraOwn }: DriveListing,
): Promise<boolean> {
  for (const file of own ? [own, ...extraOwn] : []) {
    const removed = await run.drive.remove(file.id);
    if (!removed.ok) {
      faults.note(removed.error);
      return false;
    }
  }
  return note(run, faults, [...placeStatements(before), deleteSyncStateStatement('job')]);
}

/** True once the job is gone; a normal run may then go on. */
export async function goOnRestore(
  parts: JobParts,
  job: RestoreJob,
  faults: Faults,
): Promise<boolean> {
  const { run } = parts;
  const { restoreId } = job;
  const done = () => note(run, faults, [deleteSyncStateStatement('job')]);
  let { before } = job;
  for (let round = 1; round <= ROUNDS; round += 1) {
    const first = await list(run, faults);
    if (!first || !(await send(parts, first, faults))) return false;
    const listing = await list(run, faults);
    if (!listing) return false;
    const { marker } = listing;
    if (marker.restoreId === restoreId) return done();
    if (isSamePlace(marker, before)) {
      const written = await writeMarker(run.drive, markerAfterRestore(before, restoreId));
      if (written.ok) return done();
      faults.note(written.error);
      return false;
    }
    if (marker.erasedEpoch > before.erasedEpoch) return keepHere(run, faults, before, listing);
    // Another Restore got in first: this one is counted from it.
    before = marker;
    const counted = await note(run, faults, [
      ...placeStatements(markerAfterRestore(before, restoreId)),
      jobStatement({ kind: 'restore', restoreId, before }),
    ]);
    if (!counted) return false;
  }
  return false;
}
