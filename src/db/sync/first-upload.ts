/**
 * The join of a Device to an empty Drive: `recording` on, then the tie, the Device id and name and
 * the marker's place in one write. The upload that follows is the normal one.
 */
import type { AccountTie } from '@/domain/sync/account-tie';
import type { EpochPlace } from '@/domain/sync/epoch';
import type { SyncActionResult } from '@/domain/sync/status';

import type { Statement } from '../client/db-client';
import { writeGateOf } from '../hooks/query-client';
import {
  planSyncDevice,
  readSyncDevice,
  setSyncTieStatement,
  type SyncDevice,
} from '../repositories/sync-device-repository';
import {
  deleteSyncStateStatement,
  FAIL_IF_NOT_RECORDING,
  setSyncStateStatement,
} from '../repositories/sync-state-repository';
import type { DriveListing } from './read-listing';
import { notWritten, type SyncRun } from './sync-run';

/** The marker's `epoch` and `restoreId`, as this Device's own. */
export function placeStatements({ epoch, restoreId }: EpochPlace): Statement[] {
  return [
    setSyncStateStatement('epoch', String(epoch)),
    restoreId === null
      ? deleteSyncStateStatement('restoreId')
      : setSyncStateStatement('restoreId', restoreId),
  ];
}

/**
 * The tie, with the Device id and name where none are stored yet. A tied Device has nothing left
 * to be asked, so the note of that goes in the same write.
 */
export function tieStatements(stored: SyncDevice, tie: AccountTie): Statement[] {
  const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  return [
    setSyncTieStatement(tie),
    deleteSyncStateStatement('asked'),
    ...planSyncDevice(stored, userAgent).statements,
  ];
}

/**
 * `done` once tied. `account` is asked inside the quiet turn, so that a sign-out wins. A Clear
 * between the two writes fails the second one.
 */
export async function joinEmptyDrive(
  run: SyncRun,
  listing: DriveListing,
  account: () => AccountTie | null,
): Promise<SyncActionResult> {
  const failed = { kind: 'failed' } as const;
  // A write of its own, before any read for the upload: a Clear then takes it away again.
  if (!(await run.write([setSyncStateStatement('recording', '1')]))) return notWritten(run);
  const gate = writeGateOf(run.queryClient);
  if (!gate) return failed;
  const turn = await gate.whenQuiet(run.tracker, async (): Promise<SyncActionResult> => {
    const stored = await readSyncDevice(run.client);
    const tie = account();
    if (stored.tie !== null) return { kind: 'not-asked' };
    if (tie === null) return { kind: 'stopped' };
    const written = await run.write([
      FAIL_IF_NOT_RECORDING,
      ...tieStatements(stored, tie),
      ...(listing.hasMarker ? placeStatements(listing.marker) : []),
    ]);
    return written ? { kind: 'done' } : failed;
  });
  return turn === null ? { kind: 'saving' } : turn.value;
}
