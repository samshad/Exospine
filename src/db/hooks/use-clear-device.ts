import { useMutation, type UseMutationResult, useQueryClient } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { AnswerLostError, StorageError } from '../client/storage-error';
import { readSyncDevice } from '../repositories/sync-device-repository';
import { hasUnsent } from '../repositories/sync-state-repository';
import { browserKeyValueStore } from '../save/ports';
import { clearThisDevice } from '../snapshot/clear-device';
import { announceDeviceCleared } from '../snapshot/device-cleared';
import { SYNC_ACTION_KEY } from '../sync/write-gate';
import { useDatabase } from './database-context';

export interface UseClearDeviceOptions {
  onResetBookScope?: () => void;
}

/** The Clear did not save, and another tab has taken over: this one is stopped. */
export class StoppedTabClearError extends StorageError {}

/** Tied, with changes only here, and no Safety Backup: nothing was cleared, so ask the person. */
export class ClearSafetyBackupError extends Error {}

export interface ClearDeviceInput {
  readonly withoutSafetyBackup?: true;
}

/** May be left out: `mutate()` needs `void`, which lint allows only as a type argument. */
type ClearVariables = ClearDeviceInput | ReturnType<() => void>;

/**
 * Wipes all local SQLite tables and `device_preferences` and resets `SaveTracker`. It is tried
 * once. Once it is saved, empties the session parts, tells the other tabs, signs
 * out of Google, invokes `onResetBookScope` if provided, asks for the file to be
 * rewritten and clears the TanStack Query cache.
 */
export function useClearDevice(
  options?: UseClearDeviceOptions,
): UseMutationResult<void, DbError, ClearVariables> {
  const { client, tracker, compactAfterClear, session, sync } = useDatabase();
  const queryClient = useQueryClient();

  const finish = async () => {
    announceDeviceCleared(browserKeyValueStore());
    // Not waited for: signing out takes effect here at once. It does nothing if never signed in.
    void session.signOut();
    options?.onResetBookScope?.();
    // Asked before the queries, so the worker runs it before anything new can be saved.
    void compactAfterClear();
    await queryClient.resetQueries();
  };

  async function keepCopy(): Promise<void> {
    // A stopped tab is told by the clear itself.
    if (tracker.getState().stopped) return;
    const { tie } = await readSyncDevice(client);
    if (tie === null) return;
    if (tracker.getState().unsavedCount === 0 && !(await hasUnsent(client))) return;
    if ((await sync.beforeClear()).kind !== 'done') throw new ClearSafetyBackupError();
  }

  /** A stopped tab gives the disk's reason too, so the tracker is asked. A lost answer stays one. */
  const clear = async (input: ClearVariables) => {
    if (!input?.withoutSafetyBackup) await keepCopy();
    try {
      await clearThisDevice(tracker);
    } catch (error) {
      if (error instanceof AnswerLostError || !tracker.getState().stopped) throw error;
      throw new StoppedTabClearError(error);
    }
  };

  return useMutation({
    mutationKey: SYNC_ACTION_KEY,
    mutationFn: clear,
    onSuccess: finish,
  });
}
