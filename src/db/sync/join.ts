/**
 * The two answers of a Device that joins with data on both sides: Combine, and Replace with the
 * Drive data. Each reads Drive anew and writes the tie in the same transaction as the data, so
 * that a cut before it leaves the Device as it was, to be asked again.
 */
import { DEFAULT_ACCOUNT_ID } from '@/domain/accounts/account';
import { utcMillis } from '@/domain/dates/instant';
import { checkBrake } from '@/domain/sync/brake';
import { firstDeviceName } from '@/domain/sync/device-name';
import { joinData } from '@/domain/sync/first-join';
import type { SyncActionResult } from '@/domain/sync/status';
import { deviceNow } from '@/shared/lib/device-clock';

import { writeGateOf } from '../hooks/query-client';
import { movePrimaryStatement } from '../repositories/account-merge-statements';
import { readSyncDevice, type SyncDevice } from '../repositories/sync-device-repository';
import {
  getSyncState,
  readMergeBase,
  setSyncStateStatement,
} from '../repositories/sync-state-repository';
import { readSyncedData } from '../snapshot/export-snapshot';
import { type ActionParts, faultResult } from './action-parts';
import { noteAsked } from './asked-note';
import { joinEmptyDrive, placeStatements, tieStatements } from './first-upload';
import { type UsableFiles, usableFiles } from './place-files';
import { type DriveListing, readListing } from './read-listing';
import { noticeStatement, planReplacement, replaceData } from './replace';
import { noCopy, type SafetyBackup, saveSafetyBackup } from './safety-backup';
import { joinKey } from './sync-pass';
import { notWritten } from './sync-run';
import { writeMerge } from './write-merge';

/** How often the plan is made again when a save came between it and the write. */
const TRIES = 3;

interface Source {
  readonly listing: DriveListing;
  readonly files: Extract<UsableFiles, { kind: 'usable' }>;
}

type Answer = SyncActionResult;
/** `stale`: plan again. `need-copy`: the plan removes much, so a Safety Backup comes first. */
interface Again {
  readonly kind: 'stale' | 'need-copy';
}
type Turn = Answer | Again;

const isAgain = (turn: Turn): turn is Again => turn.kind === 'stale' || turn.kind === 'need-copy';

const NOT_ASKED: Answer = { kind: 'not-asked' };
const FAILED: Answer = { kind: 'failed' };

/** Stops the join at a question of its own, which the next runs leave standing. */
async function stopAt(
  { run, findings, account }: ActionParts,
  listing: DriveListing,
  question: NonNullable<ActionParts['findings']['question']>,
): Promise<Answer> {
  findings.question = question;
  findings.joinStop = await joinKey(run, listing);
  await noteAsked(run, findings, account(), listing.marker);
  return question.kind === 'newer-version' ? { kind: 'newer' } : NOT_ASKED;
}

/** Drive as it is now, when the question still stands. */
async function listAnew(parts: ActionParts): Promise<DriveListing | Answer> {
  const { run, findings, account } = parts;
  if (findings.question?.kind !== 'join-choice') return NOT_ASKED;
  const device = await readSyncDevice(run.client);
  if (device.tie !== null) return NOT_ASKED;
  if (account() === null) return { kind: 'stopped' };
  if ((await getSyncState(run.client, 'job')) !== null) return { kind: 'busy' };
  const listed = await readListing(run.drive, device.deviceId);
  return listed.ok ? listed.value : faultResult(listed.error);
}

/** The files in `listing` that may join this Device's data or replace it. */
async function readSource(parts: ActionParts, listing: DriveListing): Promise<Source | Answer> {
  const { run, findings } = parts;
  const files = await usableFiles(run, listing);
  switch (files.kind) {
    case 'usable':
      return { listing, files };
    case 'fault':
      return faultResult(files.error);
    case 'newer': {
      const { found, supported, device: from } = files;
      return stopAt(parts, listing, { kind: 'newer-version', found, supported, device: from });
    }
    case 'damaged':
      findings.damaged = files.damaged;
      return { kind: 'damaged', devices: files.damaged };
    case 'missing':
      return { kind: 'missing' };
  }
}

/** The write went through and only its answer was lost, when the tie is there. */
async function afterFailed({ run }: ActionParts): Promise<Answer> {
  return (await readSyncDevice(run.client)).tie === null ? FAILED : { kind: 'done' };
}

/** To be run inside a quiet turn: what both answers look at again before they write. */
async function stillAsked({ run, account }: ActionParts) {
  const base = await readMergeBase(run.client);
  const device = await readSyncDevice(run.client);
  const tie = account();
  // A Clear has been here, or the Device has joined meanwhile.
  if (!base.recording || device.tie !== null) return NOT_ASKED;
  return tie === null ? ({ kind: 'stopped' } as const) : { base, device, tie };
}

async function quietly({ run }: ActionParts, work: () => Promise<Turn>): Promise<Turn> {
  const gate = writeGateOf(run.queryClient);
  if (!gate) return FAILED;
  const turn = await gate.whenQuiet(run.tracker, work);
  return turn === null ? { kind: 'saving' } : turn.value;
}

const deviceName = ({ name }: SyncDevice): string =>
  name ?? firstDeviceName(typeof navigator === 'undefined' ? '' : navigator.userAgent);

function combineTurn(parts: ActionParts, source: Source, copy: SafetyBackup | null) {
  const { run } = parts;
  const { listing, files } = source;
  return quietly(parts, async () => {
    const asked = await stillAsked(parts);
    if ('kind' in asked) return asked;
    const local = await readSyncedData(run.client);
    const here = deviceName(asked.device);
    const plan = joinData(local, files.files, here, utcMillis(deviceNow()));
    if ('kind' in plan) {
      const { code, devices } = plan;
      return stopAt(parts, listing, { kind: 'currency-clash', code, devices });
    }
    if (copy === null && checkBrake(local, plan, files.files) !== null)
      return { kind: 'need-copy' };
    if (run.stopped()) return { kind: 'stopped' };
    const to = plan.movedDefaultTo;
    const outcome = await writeMerge(run, {
      plan,
      // With a copy, the write fails after any save that the copy does not hold.
      base: copy?.base ?? asked.base,
      incoming: files.files.map((file) => file.data),
      seen: files.seen,
      also: [
        ...tieStatements(asked.device, asked.tie),
        ...placeStatements(listing.marker),
        // A primary Account that was the Default one stays that Account under its new id.
        ...(to === null ? [] : [movePrimaryStatement(DEFAULT_ACCOUNT_ID, to)]),
        ...(copy === null ? [] : [noticeStatement({ kind: 'safety-saved', safetyId: copy.id })]),
      ],
    });
    if (outcome === 'written') return { kind: 'done' };
    return outcome === 'stale' ? { kind: 'stale' } : afterFailed(parts);
  });
}

function replaceTurn(
  parts: ActionParts,
  { listing, files }: Source,
  data: Parameters<typeof replaceData>[1]['data'],
  copy: SafetyBackup,
) {
  return quietly(parts, async () => {
    const asked = await stillAsked(parts);
    if ('kind' in asked) return asked;
    const outcome = await replaceData(parts.run, {
      data,
      seen: files.seen,
      marker: listing.marker,
      base: copy.base,
      also: [
        ...tieStatements(asked.device, asked.tie),
        noticeStatement({ kind: 'safety-saved', safetyId: copy.id }),
      ],
    });
    if (outcome === 'written') return { kind: 'done' };
    return outcome === 'stale' ? { kind: 'stale' } : afterFailed(parts);
  });
}

/** `recording` on, in a write of its own, before any look at the data. */
const record = ({ run }: ActionParts) => run.write([setSyncStateStatement('recording', '1')]);

/** Runs `attempt` until the data holds still; then shows what was written. */
async function retried(parts: ActionParts, attempt: () => Promise<Turn>): Promise<Answer> {
  const { run, findings } = parts;
  for (let tries = 1; tries <= TRIES; tries += 1) {
    const answer = await attempt();
    if (isAgain(answer)) continue;
    if (answer.kind !== 'done') return answer;
    Object.assign(findings, { question: null, joinStop: null, damaged: [] });
    if (!run.stopped()) await run.queryClient.invalidateQueries();
    return answer;
  }
  // Something is saved all the time.
  return { kind: 'saving' };
}

/** With no Device file left there is nothing to combine with: this Device's data is the first. */
function combineAlone(parts: ActionParts, listing: DriveListing): Promise<Answer> {
  return retried(parts, async () => {
    const answer = await joinEmptyDrive(parts.run, listing, () => parts.account());
    return answer.kind === 'failed' ? afterFailed(parts) : answer;
  });
}

export async function combine(parts: ActionParts): Promise<Answer> {
  const listing = await listAnew(parts);
  if ('kind' in listing) return listing;
  if (listing.deviceFiles.length === 0) return combineAlone(parts, listing);
  const source = await readSource(parts, listing);
  if ('kind' in source) return source;
  // A file that could not be fetched would be merged later, against a Device that has joined.
  if (source.files.fault) return faultResult(source.files.fault);
  if (!(await record(parts))) return notWritten(parts.run);
  return retried(parts, async () => {
    const answer = await combineTurn(parts, source, null);
    if (answer.kind !== 'need-copy') return answer;
    const saved = await saveSafetyBackup(parts.run, 'brake');
    return saved.ok ? combineTurn(parts, source, saved.value) : noCopy(saved.error);
  });
}

export async function replaceWithDrive(parts: ActionParts): Promise<Answer> {
  const listing = await listAnew(parts);
  if ('kind' in listing) return listing;
  const source = await readSource(parts, listing);
  if ('kind' in source) return source;
  // Before any copy: an open clash makes none.
  const data = planReplacement(source.files.files);
  if ('kind' in data) {
    const { code, devices } = data;
    return stopAt(parts, source.listing, { kind: 'currency-clash', code, devices });
  }
  if (!(await record(parts))) return notWritten(parts.run);
  return retried(parts, async () => {
    const saved = await saveSafetyBackup(parts.run, 'replace');
    return saved.ok ? replaceTurn(parts, source, data, saved.value) : noCopy(saved.error);
  });
}
