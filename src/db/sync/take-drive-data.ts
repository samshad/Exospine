/**
 * The one place where a Device takes over what Drive holds: an untouched Device that joins, and one
 * that is behind a Restore. B3 fills it. Until then nothing is merged and nothing is uploaded.
 */
import type { DriveListing } from './read-listing';
import type { SyncRun } from './sync-run';

export type TakeReason = 'untouched' | 'behind';

export function takeDriveData(
  _run: SyncRun,
  _listing: DriveListing,
  _reason: TakeReason,
): Promise<void> {
  return Promise.resolve();
}
