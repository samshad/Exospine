/**
 * One run: list, read the markers, stop at a question, merge, upload. What it finds goes into the
 * findings; the answer says only whether Drive asks to wait.
 */
import { type AccountTie, type StoredTie, tieStanding } from '@/domain/sync/account-tie';
import { standing } from '@/domain/sync/epoch';
import { isUntouched } from '@/domain/sync/first-join';

import { readSyncDevice } from '../repositories/sync-device-repository';
import { getSyncState, hasUnsent, readSeq } from '../repositories/sync-state-repository';
import type { SessionState } from '../session/session-state';
import { readSyncedData } from '../snapshot/export-snapshot';
import { noteAsked, wasAsked } from './asked-note';
import { checkDrive, type CheckOutcome } from './check';
import { goOnErase } from './erase';
import { joinEmptyDrive } from './first-upload';
import { type DriveListing, readListing } from './read-listing';
import { goOnRestore } from './restore-job';
import { createFaults, type Faults } from './sync-faults';
import { readSyncJob } from './sync-job';
import type { SyncFindings } from './sync-status';
import type { SyncRun } from './sync-run';
import type { RunEnd } from './sync-timer';
import { takeDriveData } from './take-drive-data';
import type { TakeReason } from './take-over';
import { readEpochPlace, uploadOwnFile } from './upload';

export interface PassParts {
  readonly run: SyncRun;
  readonly findings: SyncFindings;
  readonly session: () => SessionState;
  /** Tells the screens that the findings changed. */
  readonly changed: () => Promise<void>;
  /** After an Erase All Data has cleared this Device. */
  readonly cleared: () => void;
}

/** The account to tie to, or to have been tied to; null when Drive must not be touched. */
export function accountOf(session: SessionState, tie: StoredTie): AccountTie | null {
  if (session.kind !== 'signed-in' || session.accountId === null) return null;
  const standing = tieStanding(session, tie);
  if (standing !== 'none' && standing !== 'same') return null;
  return { accountId: session.accountId, email: session.email ?? '' };
}

/** After an erase: a file of this Device that is still there goes. No local data is touched. */
async function removeOwnFiles(run: SyncRun, listing: DriveListing, faults: Faults): Promise<void> {
  const own = listing.own ? [listing.own, ...listing.extraOwn] : [];
  for (const file of own) {
    const removed = await run.drive.remove(file.id);
    if (!removed.ok) faults.note(removed.error);
  }
}

async function upload(parts: PassParts, listing: DriveListing, faults: Faults): Promise<void> {
  const { run, findings } = parts;
  findings.uploading = true;
  await parts.changed();
  let behind = false;
  try {
    const outcome = await uploadOwnFile(run, listing);
    if (outcome.kind === 'fault') faults.note(outcome.error);
    else if (outcome.kind === 'uploaded') faults.note(outcome.fault);
    else if (outcome.kind === 'erased') {
      findings.gone = 'erased';
      faults.note(outcome.fault);
    } else behind = outcome.kind === 'behind';
  } finally {
    findings.uploading = false;
  }
  if (behind) {
    findings.behind = true;
    await take(parts, listing, 'behind', faults);
  }
}

function take(parts: PassParts, listing: DriveListing, reason: TakeReason, faults: Faults) {
  const account = () => accountOf(parts.session(), null);
  return takeDriveData({ ...parts, faults, account }, listing, reason);
}

/** Keeps what the check found; true when the run may go on to the upload. */
function noteCheck(findings: SyncFindings, outcome: CheckOutcome, faults: Faults): boolean {
  if (outcome.kind === 'fault') {
    faults.note(outcome.error);
    return false;
  }
  if (outcome.kind === 'newer') {
    const { found, supported, device } = outcome;
    findings.question = { kind: 'newer-version', found, supported, device };
    return false;
  }
  findings.damaged = outcome.damaged;
  if (outcome.kind === 'brake') {
    const { count, device } = outcome;
    findings.question = { kind: 'brake', count, device };
    return false;
  }
  if (outcome.kind === 'currency-clash') {
    const { code, devices } = outcome;
    findings.question = { kind: 'currency-clash', code, devices };
    return false;
  }
  // `stale` and `busy` are no faults: the next run plans again. The clash stays until looked at.
  if (outcome.kind !== 'done') {
    if (outcome.kind === 'failed') faults.failWrite();
    return false;
  }
  findings.question = null;
  faults.note(outcome.fault);
  if (!outcome.ownUnread) return true;
  // The changes wait until the own file has been merged.
  faults.note({ fault: 'failed' });
  return false;
}

/** A Device that has joined and stands where the marker does. */
async function syncJoined(parts: PassParts, listing: DriveListing, faults: Faults): Promise<void> {
  const { run, findings } = parts;
  const open = findings.question?.kind;
  // These wait for an answer; the markers have been read, and that is all until then.
  if (open === 'newer-version' || open === 'brake') return;
  const outcome = await checkDrive(run, listing);
  if (run.stopped() || !noteCheck(findings, outcome, faults)) return;
  const own = await getSyncState(run.client, 'ownRevision');
  // A merge that changed the data took `ownRevision` away in its own write.
  const needed = own === null || listing.own?.revision !== own || (await hasUnsent(run.client));
  if (needed) await upload(parts, listing, faults);
}

const filesKey = ({ deviceFiles }: DriveListing): string =>
  deviceFiles
    .map((file) => `${file.id} ${file.revision}`)
    .sort()
    .join();

/**
 * The Device files and this Device's saves as they are now, to tell whether a join would stop at
 * the same again: a clash may be mended in Drive or here.
 */
export const joinKey = async (run: SyncRun, listing: DriveListing): Promise<string> =>
  `${String(await readSeq(run.client))} ${filesKey(listing)}`;

/** A Device that never joined. */
async function join(parts: PassParts, listing: DriveListing, faults: Faults): Promise<void> {
  const { run, findings } = parts;
  const account = () => accountOf(parts.session(), null);
  if (listing.deviceFiles.length > 0) {
    if (isUntouched(await readSyncedData(run.client))) {
      await take(parts, listing, 'untouched', faults);
      return;
    }
    if (findings.joinStop !== (await joinKey(run, listing))) {
      findings.question = { kind: 'join-choice' };
    }
    // An Erase All Data still removing files must not count as asked since it, or the question
    // would stay open after they are gone.
    const { erasedEpoch } = listing.marker;
    if (listing.deviceFiles.some((file) => Number(file.properties.epoch ?? 0) >= erasedEpoch)) {
      await noteAsked(run, findings, account(), listing.marker);
    }
    return;
  }
  findings.joinStop = null;
  // Once asked, only "Combine" sends this Device's data: "Replace" must never end as that.
  if (await wasAsked(run, findings, account(), listing.marker)) {
    findings.question = { kind: 'join-choice' };
    return;
  }
  findings.question = null;
  const joined = await joinEmptyDrive(run, listing, account);
  if (joined.kind === 'done') await upload(parts, listing, faults);
}

/** No normal run while a job is open: it is gone on with here. True when one may follow. */
async function goOnJob(parts: PassParts, text: string, faults: Faults): Promise<boolean> {
  const job = readSyncJob(text);
  if (job?.kind === 'restore') return goOnRestore(parts, job, faults);
  // It cannot be read: nothing may start beside it.
  if (!job) faults.failWrite();
  // Only for the account the Erase was asked for. No run follows: done, this Device is signed out.
  else if (accountOf(parts.session(), null)?.accountId === job.accountId) {
    await goOnErase(parts, job, faults);
  }
  return false;
}

async function walk(parts: PassParts, faults: Faults): Promise<boolean> {
  const { run, findings } = parts;
  // Place before tie, both before the listing: a Clear between them then leaves no tie.
  const place = await readEpochPlace(run.client);
  const device = await readSyncDevice(run.client);
  // After a Clear, what was found belongs to data that is gone.
  if (findings.deviceId !== null && findings.deviceId !== device.deviceId) {
    Object.assign(findings, { question: null, gone: null, trouble: null, damaged: [] });
    Object.assign(findings, { behind: false, joinStop: null, asked: null });
  }
  findings.deviceId = device.deviceId;
  if (device.tie !== null) findings.asked = null;
  if (!accountOf(parts.session(), device.tie)) return false;
  const job = await getSyncState(run.client, 'job');
  // Walked again after it: the job may have moved this Device's place.
  if (job !== null) return (await goOnJob(parts, job, faults)) ? walk(parts, faults) : true;
  const listed = await readListing(run.drive, device.deviceId);
  if (!listed.ok) {
    faults.note(listed.error);
    return true;
  }
  const listing = listed.value;
  if (device.tie === null) {
    findings.gone = null;
    await join(parts, listing, faults);
    findings.deviceId = (await readSyncDevice(run.client)).deviceId;
    return true;
  }
  const where = standing(place, listing.marker);
  findings.gone = where === 'erased' ? 'erased' : listing.removed ? 'removed' : null;
  if (where === 'erased') await removeOwnFiles(run, listing, faults);
  findings.behind = where === 'behind' && !findings.gone;
  if (findings.gone) return true;
  if (where === 'behind') await take(parts, listing, 'behind', faults);
  else await syncJoined(parts, listing, faults);
  return true;
}

/** Never rejects. */
export async function syncPass(parts: PassParts): Promise<RunEnd> {
  const { run, findings } = parts;
  const faults = createFaults();
  let asked = true;
  try {
    asked = await walk(parts, faults);
  } catch {
    // Storage that does not answer, or a closed database.
    faults.failWrite();
  }
  if (run.stopped()) return {};
  const { trouble, offline, end } = faults.result();
  // A run that asked nothing of Drive says nothing about it.
  if (asked) Object.assign(findings, { trouble, offline });
  await parts.changed();
  return end;
}
