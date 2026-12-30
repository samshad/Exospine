/** How an answer of the person on a tied Device begins: its account, no open job, a new listing. */
import type { SyncActionFault } from '@/domain/sync/status';

import { readSyncDevice } from '../repositories/sync-device-repository';
import { getSyncState } from '../repositories/sync-state-repository';
import { type ActionParts, faultResult } from './action-parts';
import { type DriveListing, readListing } from './read-listing';

export async function readTiedListing({
  run,
  account,
}: ActionParts): Promise<{ deviceId: string | null; listing: DriveListing } | SyncActionFault> {
  const { tie, deviceId } = await readSyncDevice(run.client);
  if (tie === null) return { kind: 'not-asked' };
  if (account(tie) === null) return { kind: 'stopped' };
  if ((await getSyncState(run.client, 'job')) !== null) return { kind: 'busy' };
  const listed = await readListing(run.drive, deviceId);
  return listed.ok ? { deviceId, listing: listed.value } : faultResult(listed.error);
}
