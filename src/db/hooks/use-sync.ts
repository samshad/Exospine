import { useSyncExternalStore } from 'react';

import type { SyncStatus } from '@/domain/sync/status';

import type { SyncService } from '../sync/sync-service';
import { useDatabase } from './database-context';

export function useSyncStatus(): SyncStatus {
  const { sync } = useDatabase();
  return useSyncExternalStore(sync.subscribe, sync.getStatus);
}

export type SyncActions = Pick<
  SyncService,
  | 'checkNow'
  | 'combine'
  | 'replace'
  | 'applyDeletions'
  | 'keepItems'
  | 'startAgain'
  | 'dismissNotice'
  | 'downloadSafetyBackup'
>;

/** The same functions for as long as the database lives, so an effect may depend on them. */
export function useSyncActions(): SyncActions {
  return useDatabase().sync;
}
