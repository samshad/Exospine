/** What the person's actions work with, and how their answers are named. */
import type { AccountTie, StoredTie } from '@/domain/sync/account-tie';
import type { SyncActionFault } from '@/domain/sync/status';

import type { DriveError } from './drive-port';
import type { SyncFindings } from './sync-status';
import type { SyncRun } from './sync-run';

export interface ActionParts {
  readonly run: SyncRun;
  readonly findings: SyncFindings;
  /** The signed-in account; null when Drive must not be touched. Without `tie`, never tied. */
  readonly account: (tie?: StoredTie) => AccountTie | null;
}

export function faultResult({ fault }: DriveError): SyncActionFault {
  if (fault === 'offline' || fault === 'busy') return { kind: fault };
  return { kind: fault === 'signed-out' ? 'stopped' : 'failed' };
}
