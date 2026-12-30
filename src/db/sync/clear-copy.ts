/** The Safety Backup before Clear This Device drops changes that Drive does not have. */
import { standing } from '@/domain/sync/epoch';
import type { SyncActionResult } from '@/domain/sync/status';

import { readSyncDevice } from '../repositories/sync-device-repository';
import { settleInTime } from '../save/saves-hang';
import type { ActionParts } from './action-parts';
import { readListing } from './read-listing';
import { noCopy, saveSafetyBackup } from './safety-backup';
import { readEpochPlace } from './upload';

export async function keepClearCopy({ run, account }: ActionParts): Promise<SyncActionResult> {
  const failed = { kind: 'safety-failed' } as const;
  // The copy holds what is stored, so a waiting change is saved first.
  const settled = await settleInTime(run.tracker);
  if (settled === null) return { kind: 'saving' };
  if (!settled) return failed;
  const { tie, deviceId } = await readSyncDevice(run.client);
  if (tie === null || account(tie) === null) return failed;
  // Read before Drive is asked: no time limit ends it if a save begins to hang meanwhile.
  const place = await readEpochPlace(run.client);
  // After an Erase All Data a copy would put the data back into Drive (SRS 02 §5.3.12).
  try {
    const listed = await readListing(run.drive, deviceId);
    if (!listed.ok) return failed;
    const { marker } = listed.value;
    if (standing(place, marker) === 'erased') return failed;
  } catch {
    return failed;
  }
  const saved = await saveSafetyBackup(run, 'clear');
  return saved.ok ? { kind: 'done' } : noCopy(saved.error);
}
