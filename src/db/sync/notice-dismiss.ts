/** Closes the stored notice. The others are never stored, so this cannot answer a question. */
import type { SyncActionResult } from '@/domain/sync/status';

import type { ReadClient } from '../client/db-client';
import { deleteSyncStateStatement, getSyncState } from '../repositories/sync-state-repository';
import { saveKeys } from '../save/save-keys';
import { saveThroughTracker } from '../save/save-write';
import type { Database } from '../startup/start-database';

export async function dismissStoredNotice(
  client: ReadClient,
  tracker: Database['tracker'],
): Promise<SyncActionResult> {
  try {
    await saveThroughTracker(tracker, saveKeys.syncState, [deleteSyncStateStatement('notice')]);
    return { kind: 'done' };
  } catch {
    // Only the answer may be lost.
    const gone = await getSyncState(client, 'notice').then(
      (notice) => notice === null,
      () => false,
    );
    return { kind: gone ? 'done' : 'failed' };
  }
}
