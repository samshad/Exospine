/**
 * One run: list, read the markers, stop at a question, merge, upload. What it finds goes into the
 * findings; the answer says only whether Drive asks to wait.
 */
import { type AccountTie, type StoredTie, tieStanding } from '@/domain/sync/account-tie';
import { standing } from '@/domain/sync/epoch';
import { isUntouched } from '@/domain/sync/first-join';

import { readSyncDevice } from '../repositories/sync-device-repository';
import { getSyncState, hasUnsent } from '../repositories/sync-state-repository';
import type { SessionState } from '../session/session-state';
import { readSyncedData } from '../snapshot/export-snapshot';
import { checkDrive, type CheckOutcome } from './check';
import type { DriveError } from './drive-port';
import { joinEmptyDrive } from './first-upload';
import { type DriveListing, readListing } from './read-listing';
import type { SyncFindings } from './sync-status';
import type { SyncRun } from './sync-run';
import type { RunEnd } from './sync-timer';
import { takeDriveData } from './take-drive-data';
import { readEpochPlace, uploadOwnFile } from './upload';

export interface PassParts {
  readonly run: SyncRun;
  readonly findings: SyncFindings;
  readonly session: () => SessionState;
  /** Tells the screens that the findings changed. */
  readonly changed: () => Promise<void>;
}

/** What the faults of one run add up to. Offline and signed-out are not troubles of Drive. */
function createFaults() {
  let trouble: SyncFindings['trouble'] = null;
  let offline = false;
  let end: RunEnd = {};
  return {
    note(error: DriveError | undefined): void {
      if (!error) return;
      const { fault, retryAfterMs } = error;
      if (fault === 'offline') offline = true;
      else if (fault === 'busy') {
        trouble = 'busy';
        end = { busy: retryAfterMs === undefined ? {} : { retryAfterMs } };
      } else if (fault === 'full' || fault === 'failed') trouble = fault;
    },
    failWrite(): void {
      trouble = 'failed';
    },
    result: () => ({ trouble, offline, end }),
  };
}

type Faults = ReturnType<typeof createFaults>;

/** The account to tie to, or to have been tied to; null when Drive must not be touched. */
function accountOf(session: SessionState, tie: StoredTie): AccountTie | null {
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
  try {
    const outcome = await uploadOwnFile(run, listing);
    if (outcome.kind === 'fault') faults.note(outcome.error);
    else if (outcome.kind === 'uploaded') faults.note(outcome.fault);
    else if (outcome.kind === 'erased') {
      findings.gone = 'erased';
      faults.note(outcome.fault);
    } else if (outcome.kind === 'behind') await takeDriveData(run, listing, 'behind');
  } finally {
    findings.uploading = false;
  }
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
  const needed =
    (outcome.kind === 'done' && outcome.changed) ||
    own === null ||
    listing.own?.revision !== own ||
    (await hasUnsent(run.client));
  if (needed) await upload(parts, listing, faults);
}

/** A Device that never joined. */
async function join(parts: PassParts, listing: DriveListing, faults: Faults): Promise<void> {
  const { run, findings } = parts;
  if (listing.deviceFiles.length > 0) {
    if (isUntouched(await readSyncedData(run.client))) {
      findings.question = null;
      await takeDriveData(run, listing, 'untouched');
    } else findings.question = { kind: 'join-choice' };
    return;
  }
  findings.question = null;
  const tied = await joinEmptyDrive(run, listing, () => accountOf(parts.session(), null));
  if (tied) await upload(parts, listing, faults);
}

async function walk(parts: PassParts, faults: Faults): Promise<boolean> {
  const { run, findings } = parts;
  // Place before tie, both before the listing: a Clear between them then leaves no tie.
  const place = await readEpochPlace(run.client);
  const device = await readSyncDevice(run.client);
  // After a Clear, what was found belongs to data that is gone.
  if (findings.deviceId !== null && findings.deviceId !== device.deviceId) {
    Object.assign(findings, { question: null, gone: null, trouble: null, damaged: [] });
  }
  findings.deviceId = device.deviceId;
  if (!accountOf(parts.session(), device.tie)) return false;
  if ((await getSyncState(run.client, 'job')) !== null) return false;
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
  if (findings.gone) return true;
  if (where === 'behind') await takeDriveData(run, listing, 'behind');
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
