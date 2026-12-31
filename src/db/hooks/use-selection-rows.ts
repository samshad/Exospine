import { queryOptions, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useCallback } from 'react';

import type { ReadClient } from '../client/db-client';
import type { BulkEditToken } from '../repositories/bulk-statements';
import { getSelectionRows, type SelectionRow } from '../repositories/selection-rows';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';
import { useUndoBulkEdit } from './use-bulk-edit-writes';
import { useSaveState } from './use-save-state';

/** The one key and read of the rows behind selection keys. */
function selectionRowsQuery(client: ReadClient, keys: readonly string[]) {
  return queryOptions({
    queryKey: queryKeys.entriesSelection(keys),
    queryFn: () => getSelectionRows(client, keys),
  });
}

/** The Entries (with Account and Category names) behind selection keys, loaded in the list or not. */
export function useSelectionRows(keys: readonly string[]): UseQueryResult<SelectionRow[]> {
  const { client } = useDatabase();
  return useQuery({ ...selectionRowsQuery(client, keys), enabled: keys.length > 0 });
}

/**
 * The rows of exactly these keys, for a press: joins a read under way, otherwise reads again, so a
 * cached row a write made out of date is never handed back. Rejects when the read fails.
 */
export function useReadSelectionRows(): (keys: readonly string[]) => Promise<SelectionRow[]> {
  const { client } = useDatabase();
  const queryClient = useQueryClient();
  return useCallback(
    (keys: readonly string[]) =>
      queryClient.query({ ...selectionRowsQuery(client, keys), staleTime: 0 }),
    [client, queryClient],
  );
}

/**
 * What "Remove from this Budget or Goal" needs beside its own write: the ticked rows as read now,
 * a read of them for its press, the save state that press asks, and the Undo of what it wrote.
 */
export function useBulkRemoveReads(keys: readonly string[]) {
  const undoEdit = useUndoBulkEdit();
  return {
    save: useSaveState(),
    live: useSelectionRows(keys).data ?? [],
    readRows: useReadSelectionRows(),
    undo: (token: BulkEditToken) => undoEdit.mutateAsync(token),
  };
}
