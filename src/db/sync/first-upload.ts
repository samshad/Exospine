/**
 * The join of a Device to an empty Drive: `recording` on, then the tie, the Device id and name and
 * the marker's place in one write. The upload that follows is the normal one.
 */
import type { AccountTie } from '@/domain/sync/account-tie';

import { writeGateOf } from '../hooks/query-client';
import {
  planSyncDevice,
  readSyncDevice,
  setSyncTieStatement,
} from '../repositories/sync-device-repository';
import {
  deleteSyncStateStatement,
  FAIL_IF_NOT_RECORDING,
  setSyncStateStatement,
} from '../repositories/sync-state-repository';
import type { DriveListing } from './read-listing';
import type { SyncRun } from './sync-run';

function placeStatements({ marker, hasMarker }: DriveListing) {
  if (!hasMarker) return [];
  return [
    setSyncStateStatement('epoch', String(marker.epoch)),
    marker.restoreId === null
      ? deleteSyncStateStatement('restoreId')
      : setSyncStateStatement('restoreId', marker.restoreId),
  ];
}

const userAgent = (): string => (typeof navigator === 'undefined' ? '' : navigator.userAgent);

/**
 * True once tied. `account` is asked inside the quiet turn, so that a sign-out wins. A Clear
 * between the two writes fails the second one.
 */
export async function joinEmptyDrive(
  run: SyncRun,
  listing: DriveListing,
  account: () => AccountTie | null,
): Promise<boolean> {
  // A write of its own, before any read for the upload: a Clear then takes it away again.
  if (!(await run.write([setSyncStateStatement('recording', '1')]))) return false;
  const turn = await writeGateOf(run.queryClient)?.whenQuiet(run.tracker, async () => {
    const stored = await readSyncDevice(run.client);
    const tie = account();
    if (stored.tie !== null || tie === null) return false;
    return run.write([
      FAIL_IF_NOT_RECORDING,
      setSyncTieStatement(tie),
      ...planSyncDevice(stored, userAgent()).statements,
      ...placeStatements(listing),
    ]);
  });
  return turn?.value ?? false;
}
