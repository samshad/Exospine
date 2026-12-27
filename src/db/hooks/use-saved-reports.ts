import { type SavedReportId } from '@/domain';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { getSavedReport, listSavedReports } from '../repositories/saved-reports-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

/** Every Saved Report in list order (a `UseQueryResult<SavedReport[]>`). */
export function useSavedReports() {
  const { client } = useDatabase();
  return useQuery({ queryKey: queryKeys.savedReports, queryFn: () => listSavedReports(client) });
}

/**
 * One Saved Report, or null when it is gone (a `UseQueryResult<SavedReport | null>`), plus
 * `invalidated`: true from the moment a write that refreshes Saved Reports (a merge, move, restore,
 * or any Saved Report write) marked the cached row out of date until the row is read again. A plain
 * remount is not invalidated.
 */
export function useSavedReport(id: SavedReportId) {
  const { client } = useDatabase();
  const queryClient = useQueryClient();
  const queryKey = queryKeys.savedReport(id);
  const query = useQuery({ queryKey, queryFn: () => getSavedReport(client, id) });
  // Spreading reads every field, so the hook renders again when the refetch lands.
  return { ...query, invalidated: Boolean(queryClient.getQueryState(queryKey)?.isInvalidated) };
}
