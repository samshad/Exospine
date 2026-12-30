/**
 * Puts Drive's data on a Device without a question: an untouched Device that joins, and one that
 * is behind a Restore. The Device that is behind saves a Safety Backup first.
 */
import type { BackupData } from '@/domain/snapshot/backup-row-schemas';
import type { AccountTie } from '@/domain/sync/account-tie';
import type { CurrencyClash } from '@/domain/sync/currency-merge';
import { standing } from '@/domain/sync/epoch';
import { isUntouched } from '@/domain/sync/first-join';

import { writeGateOf } from '../hooks/query-client';
import { readSyncDevice } from '../repositories/sync-device-repository';
import {
  type MergeBase,
  readMergeBase,
  setSyncStateStatement,
} from '../repositories/sync-state-repository';
import { readSyncedData } from '../snapshot/export-snapshot';
import type { DriveError } from './drive-port';
import { tieStatements } from './first-upload';
import { type Unreadable, type UsableFiles, usableFiles } from './place-files';
import { type DriveListing, readListing } from './read-listing';
import { noticeStatement, planReplacement, replaceData, type Replacement } from './replace';
import { saveSafetyBackup } from './safety-backup';
import type { SyncRun } from './sync-run';
import { readEpochPlace } from './upload';

export type TakeReason = 'untouched' | 'behind';

/** How often the copy is made anew when a save came between it and the write. */
const TRIES = 3;

export type TakeOutcome =
  | { readonly kind: 'replaced'; readonly damaged: readonly string[]; readonly fault?: DriveError }
  /** The person has made something here meanwhile: they are asked. */
  | { readonly kind: 'not-untouched' }
  /** Nothing done, and nothing to say: no quiet moment, a Clear, or nothing to take over. */
  | { readonly kind: 'left' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'missing' }
  | { readonly kind: 'damaged'; readonly damaged: readonly string[] }
  | CurrencyClash
  | Unreadable;

const LEFT = { kind: 'left' } as const;

interface Source {
  readonly files: Extract<UsableFiles, { kind: 'usable' }>;
  readonly data: BackupData;
  readonly listing: DriveListing;
}

const replacement = ({ files, data, listing }: Source, base: MergeBase): Replacement => ({
  data,
  seen: files.seen,
  marker: listing.marker,
  base,
});

/** The write, made with saves held back. `stale` asks for another try. */
async function quietly(
  run: SyncRun,
  work: () => Promise<TakeOutcome | 'stale'>,
): Promise<TakeOutcome | 'stale'> {
  const gate = writeGateOf(run.queryClient);
  if (!gate) return { kind: 'failed' };
  const turn = await gate.whenQuiet(run.tracker, work);
  return turn === null ? LEFT : turn.value;
}

async function write(
  run: SyncRun,
  { files }: Source,
  planned: Replacement,
): Promise<TakeOutcome | 'stale'> {
  const outcome = await replaceData(run, planned);
  if (outcome === 'stale') return outcome;
  if (outcome === 'failed') return { kind: 'failed' };
  const { damaged, fault } = files;
  return { kind: 'replaced', damaged, ...(fault && { fault }) };
}

/** Looked at again inside the quiet turn; the tie goes in the same write. */
function joinUntouched(run: SyncRun, source: Source, account: () => AccountTie | null) {
  return quietly(run, async () => {
    const base = await readMergeBase(run.client);
    if (!base.recording) return LEFT;
    if (!isUntouched(await readSyncedData(run.client))) return { kind: 'not-untouched' };
    const device = await readSyncDevice(run.client);
    const tie = account();
    if (device.tie !== null || tie === null) return LEFT;
    const also = tieStatements(device, tie);
    return write(run, source, { ...replacement(source, base), also });
  });
}

/** The copy is uploaded before saves are held back; its `base` catches what is saved after. */
async function takeRestore(run: SyncRun, source: Source): Promise<TakeOutcome | 'stale'> {
  let base = await readMergeBase(run.client);
  let safetyId: string | null = null;
  if (!isUntouched(await readSyncedData(run.client))) {
    const saved = await saveSafetyBackup(run, 'take-over');
    // A save that waits is no fault of Drive: the next run tries again.
    if (!saved.ok) {
      return saved.error.fault === 'saving' ? LEFT : { kind: 'fault', error: saved.error };
    }
    ({ id: safetyId, base } = saved.value);
  }
  if (!base.recording) return LEFT;
  const also = [noticeStatement({ kind: 'restored', safetyId })];
  return quietly(run, () => write(run, source, { ...replacement(source, base), also }));
}

/** After an upload the pass's listing is out of date, so a Restore is taken over from a new one. */
async function freshListing(run: SyncRun): Promise<DriveListing | TakeOutcome> {
  const place = await readEpochPlace(run.client);
  const { deviceId } = await readSyncDevice(run.client);
  const listed = await readListing(run.drive, deviceId);
  if (!listed.ok) return { kind: 'fault', error: listed.error };
  const listing = listed.value;
  return standing(place, listing.marker) === 'behind' && !listing.removed ? listing : LEFT;
}

export async function takeOver(
  run: SyncRun,
  passListing: DriveListing,
  reason: TakeReason,
  account: () => AccountTie | null,
): Promise<TakeOutcome> {
  const listing = reason === 'behind' ? await freshListing(run) : passListing;
  if ('kind' in listing) return listing;
  // Before any copy of this Device's data: without usable files nothing is replaced.
  const files = await usableFiles(run, listing);
  if (files.kind !== 'usable') return files;
  const data = planReplacement(files.files);
  if ('kind' in data) return data;
  const source: Source = { files, data, listing };

  // A write of its own, before any look at the data: a Clear then takes it away again.
  if (reason === 'untouched' && !(await run.write([setSyncStateStatement('recording', '1')]))) {
    return { kind: 'failed' };
  }
  for (let tries = 1; tries <= TRIES; tries += 1) {
    if (run.stopped()) return LEFT;
    const outcome =
      reason === 'untouched'
        ? await joinUntouched(run, source, account)
        : await takeRestore(run, source);
    if (outcome === 'stale') continue;
    if (outcome.kind === 'replaced' && !run.stopped()) await run.queryClient.invalidateQueries();
    return outcome;
  }
  return LEFT;
}
