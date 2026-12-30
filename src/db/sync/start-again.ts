/**
 * The person's answer to "erased" or "removed": this Device's data goes to Drive again, by the
 * normal run that follows.
 */
import { readDriveName } from '@/domain/sync/drive-files';
import { standing } from '@/domain/sync/epoch';
import type { SyncActionResult } from '@/domain/sync/status';

import { FAIL_IF_NOT_RECORDING, FORGET_SEEN_FILES } from '../repositories/sync-state-repository';
import { type ActionParts, faultResult } from './action-parts';
import { placeStatements } from './first-upload';
import { notWritten } from './sync-run';
import { readTiedListing } from './tied-listing';
import { readEpochPlace } from './upload';

export async function startAgain(parts: ActionParts): Promise<SyncActionResult> {
  const { run, findings } = parts;
  const tied = await readTiedListing(parts);
  if ('kind' in tied) return tied;
  const { deviceId } = tied;
  const { marker, removed } = tied.listing;
  const erased = standing(await readEpochPlace(run.client), marker) === 'erased';
  if (!erased && !removed) return { kind: 'not-asked' };
  // Only after an erase: a removed Device that is behind must take over, not merge its old data
  // into the restored data. What waits for an upload stays.
  if (erased) {
    const statements = [FAIL_IF_NOT_RECORDING, FORGET_SEEN_FILES, ...placeStatements(marker)];
    if (!(await run.write(statements))) return notWritten(run);
  }
  if (removed) {
    const files = await run.drive.list();
    if (!files.ok) return faultResult(files.error);
    for (const file of files.value) {
      const name = readDriveName(file.name);
      if (name?.kind !== 'removed' || name.deviceId !== deviceId) continue;
      const gone = await run.drive.remove(file.id);
      if (!gone.ok) return faultResult(gone.error);
    }
  }
  findings.gone = null;
  return { kind: 'done' };
}
