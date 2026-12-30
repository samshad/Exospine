import { useMutation, type UseMutationResult } from '@tanstack/react-query';

import type { EraseAllResult } from '@/domain/sync/status';

import type { DbError } from '../client/db-client';
import { SYNC_ACTION_KEY } from '../sync/write-gate';
import { useDatabase } from './database-context';
import type { UseClearDeviceOptions } from './use-clear-device';

/**
 * Erase All Data. The service clears this Device and signs out itself, so only the Book scope is
 * left to reset here. An Erase that answers `waiting` goes on without this hook.
 */
export function useEraseAllData(
  options?: UseClearDeviceOptions,
): UseMutationResult<EraseAllResult, DbError, void> {
  const { sync } = useDatabase();

  return useMutation({
    mutationKey: SYNC_ACTION_KEY,
    mutationFn: () => sync.eraseAll(),
    onSuccess: ({ kind }) => {
      if (kind === 'done') options?.onResetBookScope?.();
    },
  });
}
