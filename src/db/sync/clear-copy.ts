/** The Safety Backup before Clear This Device drops changes that Drive does not have. */
import type { SyncActionResult } from '@/domain/sync/status';

import { readSyncDevice } from '../repositories/sync-device-repository';
import type { ActionParts } from './action-parts';
import { saveSafetyBackup } from './safety-backup';

export async function keepClearCopy({ run, account }: ActionParts): Promise<SyncActionResult> {
  const failed = { kind: 'safety-failed' } as const;
  // The copy holds what is stored, so a waiting change is saved first.
  if (!(await run.tracker.settle(5_000))) return failed;
  const { tie } = await readSyncDevice(run.client);
  if (tie === null || account(tie) === null) return failed;
  return (await saveSafetyBackup(run, 'clear')).ok ? { kind: 'done' } : failed;
}
