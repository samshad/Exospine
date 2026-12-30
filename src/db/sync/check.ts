/**
 * Looks at what other Devices wrote and merges it. Files are downloaded and checked first; only
 * the plan and its write happen while saves are held back.
 */
import { type Brake, checkBrake } from '@/domain/sync/brake';
import { type CurrencyClash, mergeDevices } from '@/domain/sync/currency-merge';

import { writeGateOf } from '../hooks/query-client';
import { readSyncDevice } from '../repositories/sync-device-repository';
import { getSyncState, readAutoMade, readMergeBase } from '../repositories/sync-state-repository';
import { readSyncedData } from '../snapshot/export-snapshot';
import type { DriveFile } from './drive-port';
import { isOfPlace, type Read, readFiles, type Unreadable } from './place-files';
import type { DriveListing } from './read-listing';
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

/** One plan and its write, made while no save can start. */
async function mergeOnce(
  run: SyncRun,
  { files, seen }: Read,
): Promise<MergeStop | { kind: 'written'; changed: boolean }> {
  // Before the data, so that a save after it makes the write fail.
  const base = await readMergeBase(run.client);
  // A Clear has been here: nothing of Drive may be written to the emptied Device.
  if (!base.recording) return { kind: 'stale' };
  const local = await readSyncedData(run.client);
  const { name } = await readSyncDevice(run.client);
  const plan = mergeDevices(local, files, await readAutoMade(run.client), name ?? '');
  if ('kind' in plan) return plan;
  const brake = checkBrake(local, plan, files);
  if (brake !== null) return { kind: 'brake', ...brake };
  if (run.stopped()) return { kind: 'failed' };
  const incoming = files.map((file) => file.data);
  const outcome = await writeMerge(run, { plan, base, incoming, seen });
  return outcome === 'written' ? { kind: 'written', changed: plan.changed } : { kind: outcome };
}

/** For a Device that has joined. A first merge needs its own guard and is not made here. */
export async function checkDrive(run: SyncRun, listing: DriveListing): Promise<CheckOutcome> {
  const listed = await unseen(run, listing);
  if (listed.length === 0) return { kind: 'done', changed: false, damaged: [], ownUnread: false };
  const read = await readFiles(run, listed, listing);
  if ('kind' in read) return read;
  const { damaged, fault, ownUnread } = read;
  const done = { kind: 'done', damaged, ownUnread, ...(fault && { fault }) } as const;
  if (read.files.length === 0) return { ...done, changed: false };

  const gate = writeGateOf(run.queryClient);
  if (!gate) return { kind: 'failed', damaged };
  for (let plans = 1; ; plans += 1) {
    if (run.stopped()) return { kind: 'failed', damaged };
    const turn = await gate.whenQuiet(run.tracker, () => mergeOnce(run, read));
    if (turn === null) return { kind: 'busy', damaged };
    const result = turn.value;
    if (result.kind === 'written') {
      if (!run.stopped()) await run.queryClient.invalidateQueries();
      return { ...done, changed: result.changed };
    }
    if (result.kind !== 'stale' || plans === PLANS) return { ...result, damaged };
  }
}
