import { useMutation, type UseMutationResult, useQueryClient } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { AnswerLostError, StorageError } from '../client/storage-error';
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

/**
 * Wipes all local SQLite tables and `device_preferences` and resets `SaveTracker`. It is tried
 * once. Once it is saved, empties the session parts, tells the other tabs, signs
 * out of Google, invokes `onResetBookScope` if provided, asks for the file to be
 * rewritten and clears the TanStack Query cache.
 */
export function useClearDevice(
  options?: UseClearDeviceOptions,
): UseMutationResult<void, DbError, void> {
  const { tracker, compactAfterClear, session } = useDatabase();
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

  /** A stopped tab gives the disk's reason too, so the tracker is asked. A lost answer stays one. */
  const clear = async () => {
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
