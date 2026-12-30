import { useMutation, type UseMutationResult, useQueryClient } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { AnswerLostError, StorageError } from '../client/storage-error';
import { readSyncDevice } from '../repositories/sync-device-repository';
import { getSyncState, hasUnsent } from '../repositories/sync-state-repository';
import { savesHang } from '../save/saves-hang';
import { clearThisDevice } from '../snapshot/clear-device';
import { endCleared } from '../snapshot/end-clear';
import { SYNC_ACTION_KEY } from '../sync/write-gate';
import { useDatabase } from './database-context';

export interface UseClearDeviceOptions {
  onResetBookScope?: () => void;
}

/** The Clear did not save, and another tab has taken over: this one is stopped. */
export class StoppedTabClearError extends StorageError {}

/** Tied, with data Drive may not have, and no Safety Backup: nothing was cleared, so ask the person. */
export class ClearSafetyBackupError extends Error {}

/** A save got no answer in 10 s: nothing was copied or cleared. */
export class SavingClearError extends Error {}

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

  const finish = () =>
    endCleared({
      session,
      compact: compactAfterClear,
      queryClient,
      onResetBookScope: options?.onResetBookScope,
    });

  async function keepCopy(): Promise<void> {
    // A stopped tab is told by the clear itself.
    if (tracker.getState().stopped) return;
    const { tie } = await readSyncDevice(client);
    if (tie === null) return;
    // Without `ownRevision` Drive never had a good upload, so nothing waiting proves nothing.
    if (
      tracker.getState().unsavedCount === 0 &&
      !(await hasUnsent(client)) &&
      (await getSyncState(client, 'ownRevision')) !== null
    )
      return;
    const { kind } = await sync.beforeClear();
    if (kind === 'saving') throw new SavingClearError();
    if (kind !== 'done') throw new ClearSafetyBackupError();
  }

  /** A clear behind a hanging save would be stored late, after the person was answered. */
  async function refuseHanging(): Promise<void> {
    if (await savesHang(tracker)) throw new SavingClearError();
  }

  /** A stopped tab gives the disk's reason too, so the tracker is asked. A lost answer stays one. */
  const clear = async (input: ClearVariables) => {
    await refuseHanging();
    if (!input?.withoutSafetyBackup) await keepCopy();
    // Again: a save may have begun to hang while the copy was made.
    await refuseHanging();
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
