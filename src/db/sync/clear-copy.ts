/** The Safety Backup before Clear This Device drops changes that Drive does not have. */
import type { SyncActionResult } from '@/domain/sync/status';

import { readSyncDevice } from '../repositories/sync-device-repository';
import { settleInTime } from '../save/saves-hang';
import type { ActionParts } from './action-parts';
import { noCopy, saveSafetyBackup } from './safety-backup';

export async function keepClearCopy({ run, account }: ActionParts): Promise<SyncActionResult> {
  const failed = { kind: 'safety-failed' } as const;
  // The copy holds what is stored, so a waiting change is saved first.
  const settled = await settleInTime(run.tracker);
  if (settled === null) return { kind: 'saving' };
  if (!settled) return failed;
  const { tie } = await readSyncDevice(run.client);
  if (tie === null || account(tie) === null) return failed;
  const saved = await saveSafetyBackup(run, 'clear');
  return saved.ok ? { kind: 'done' } : noCopy(saved.error);
}
