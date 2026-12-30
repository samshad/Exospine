/** What the person's actions work with, and how their answers are named. */
import type { AccountTie } from '@/domain/sync/account-tie';
import type { SyncActionResult } from '@/domain/sync/status';

import type { DriveError } from './drive-port';
import type { SyncFindings } from './sync-status';
import type { SyncRun } from './sync-run';

export interface ActionParts {
  readonly run: SyncRun;
  readonly findings: SyncFindings;
  /** The signed-in account; null when Drive must not be touched. */
  readonly account: () => AccountTie | null;
}

export function faultResult({ fault }: DriveError): SyncActionResult {
  if (fault === 'offline' || fault === 'busy') return { kind: fault };
  return { kind: fault === 'signed-out' ? 'stopped' : 'failed' };
}
