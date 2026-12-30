/**
 * Looks at what other Devices wrote and merges it. Files are downloaded and checked first; only
 * the plan and its write happen while saves are held back.
 */
import { type Brake, checkBrake, keepItems } from '@/domain/sync/brake';
import { type CurrencyClash, mergeDevices } from '@/domain/sync/currency-merge';

import { writeGateOf } from '../hooks/query-client';
import { readSyncDevice } from '../repositories/sync-device-repository';
import {
  deleteSyncStateStatement,
  getSyncState,
  readAutoMade,
  readMergeBase,
} from '../repositories/sync-state-repository';
import { readSyncedData } from '../snapshot/export-snapshot';
import type { DriveFile } from './drive-port';
import { isOfPlace, type Read, readFiles, type Unreadable } from './place-files';
import type { DriveListing } from './read-listing';
import { noticeStatement } from './replace';
import type { SafetyBackup } from './safety-backup';
import type { SyncRun } from './sync-run';
import { writeMerge } from './write-merge';

/** How often a plan is made again when a save or a Clear came in between. */
const PLANS = 3;

export type MergeStop =
  | ({ readonly kind: 'brake' } & Brake)
  | CurrencyClash
  /** `stale`: the base never held. `busy`: no quiet moment. `failed`: not written. */
  | { readonly kind: 'stale' | 'busy' | 'failed' };

export type CheckOutcome =
  /** `changed`: the data here is different now. */
  | ({ readonly kind: 'done'; readonly changed: boolean } & Omit<Read, 'files' | 'seen'>)
  | Unreadable
  | (MergeStop & Pick<Read, 'damaged'>);

/** The files of the marker's own place that this Device has not merged in this version. */
async function unseen(run: SyncRun, { deviceFiles, marker }: DriveListing): Promise<DriveFile[]> {
  const found: DriveFile[] = [];
  for (const file of deviceFiles) {
    if (!isOfPlace(file, marker)) continue;
    if ((await getSyncState(run.client, `seen:${file.id}`)) !== file.revision) found.push(file);
  }
  return found;
}

/** The person's answer to the brake, which is then not asked again. */
export type BrakeAnswer =
  /** `copy` is the Safety Backup: a save that it does not hold stops the write. */
  { readonly kind: 'apply'; readonly copy: SafetyBackup } | { readonly kind: 'keep' };

/**
 * What the merge's own write holds besides it. Without `ownRevision` an upload is owed until one
 * has gone through, also after a Reload, a cut or a lost answer. A merge that changed nothing owes
 * none, or two Devices would upload in turns for ever.
 */
function mergeNotes(changed: boolean, answer?: BrakeAnswer) {
  // After an answer the rows may all be another Device's: they are uploaded all the same.
  const upload = changed || answer ? [deleteSyncStateStatement('ownRevision')] : [];
  if (answer?.kind !== 'apply') return upload;
  // So that the person can download what was removed.
  return [...upload, noticeStatement({ kind: 'safety-saved', safetyId: answer.copy.id })];
}

type Merged = MergeStop | { readonly kind: 'written'; readonly changed: boolean };

/** The files of the marker's own place that are new to this Device, read. */
export async function readUnseen(run: SyncRun, listing: DriveListing) {
  return readFiles(run, await unseen(run, listing), listing);
}

/** One plan and its write, made while no save can start. */
async function mergeOnce(
  run: SyncRun,
  { files, seen }: Read,
  answer?: BrakeAnswer,
): Promise<Merged> {
  // Before the data, so that a save after it makes the write fail.
  const base = await readMergeBase(run.client);
  // A Clear has been here: nothing of Drive may be written to the emptied Device.
  if (!base.recording) return { kind: 'stale' };
  const local = await readSyncedData(run.client);
  const { name } = await readSyncDevice(run.client);
  const plan = mergeDevices(local, files, await readAutoMade(run.client), name ?? '');
  if ('kind' in plan) return plan;
  const brake = answer ? null : checkBrake(local, plan, files);
  if (brake !== null) return { kind: 'brake', ...brake };
  if (run.stopped()) return { kind: 'failed' };
  const incoming = files.map((file) => file.data);
  const outcome = await writeMerge(run, {
    plan: answer?.kind === 'keep' ? keepItems(local, plan) : plan,
    base: answer?.kind === 'apply' ? answer.copy.base : base,
    incoming,
    seen,
    also: mergeNotes(plan.changed, answer),
  });
  return outcome === 'written' ? { kind: 'written', changed: plan.changed } : { kind: outcome };
}

export async function mergeQuietly(
  run: SyncRun,
  read: Read,
  answer?: BrakeAnswer,
): Promise<Merged> {
  const gate = writeGateOf(run.queryClient);
  if (!gate) return { kind: 'failed' };
  const turn = await gate.whenQuiet(run.tracker, () => mergeOnce(run, read, answer));
  return turn === null ? { kind: 'busy' } : turn.value;
}

/** For a Device that has joined. A first merge needs its own guard and is not made here. */
export async function checkDrive(run: SyncRun, listing: DriveListing): Promise<CheckOutcome> {
  const read = await readUnseen(run, listing);
  if ('kind' in read) return read;
  const { damaged, fault, ownUnread } = read;
  const done = { kind: 'done', damaged, ownUnread, ...(fault && { fault }) } as const;
  if (read.files.length === 0) return { ...done, changed: false };

  for (let plans = 1; ; plans += 1) {
    if (run.stopped()) return { kind: 'failed', damaged };
    const result = await mergeQuietly(run, read);
    if (result.kind === 'written') {
      if (!run.stopped()) await run.queryClient.invalidateQueries();
      return { ...done, changed: result.changed };
    }
    if (result.kind !== 'stale' || plans === PLANS) return { ...result, damaged };
  }
}
