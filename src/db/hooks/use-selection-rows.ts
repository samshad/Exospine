import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import type { BulkEditToken } from '../repositories/bulk-statements';
import { getSelectionRows, type SelectionRow } from '../repositories/selection-rows';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';
import { useUndoBulkEdit } from './use-bulk-edit-writes';
import { useSaveState } from './use-save-state';

/** The Entries (with Account and Category names) behind selection keys, loaded in the list or not. */
export function useSelectionRows(keys: readonly string[]): UseQueryResult<SelectionRow[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.entriesSelection(keys),
    enabled: keys.length > 0,
    queryFn: () => getSelectionRows(client, keys),
  });
}

/**
 * What "Remove from this Budget or Goal" needs beside its own write: the ticked rows as read now,
 * the save state its press asks, and the Undo of what it wrote.
 */
export function useBulkRemoveReads(keys: readonly string[]) {
  const undoEdit = useUndoBulkEdit();
  return {
    save: useSaveState(),
    live: useSelectionRows(keys).data ?? [],
    undo: (token: BulkEditToken) => undoEdit.mutateAsync(token),
  };
}
