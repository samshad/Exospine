import {
  type InfiniteData,
  type UseInfiniteQueryResult,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import { type GoalId, selectionKeyOf } from '@/domain';

import type { SortCursor } from '../repositories/entry-sort-sql';
import type { FilteredPage } from '../repositories/filtered-entries';
import {
  goalEntryCount,
  listGoalEntriesPage,
  listGoalEntryKeys,
} from '../repositories/goals-repository';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';
import { useEntryPages } from './use-entry-pages';

/** The Entries linked to a Goal, newest first, a page at a time. */
export function useGoalEntries(
  goalId: GoalId,
): UseInfiniteQueryResult<InfiniteData<FilteredPage, SortCursor | null>> {
  const { client } = useDatabase();
  return useEntryPages(queryKeys.goalEntries(goalId), (cursor) =>
    listGoalEntriesPage(client, goalId, cursor),
  );
}

/** How many Entries are linked to a Goal (the count line). */
export function useGoalEntryCount(goalId: GoalId): UseQueryResult<number> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: [...queryKeys.goalEntries(goalId), 'count'],
    queryFn: () => goalEntryCount(client, goalId),
  });
}

/**
 * Reads on demand the selection keys of every linked Entry, keyed by `selectionKeyOf` as each Goal
 * row is (`listRowKey`): an Entry id, or `transfer:<group>` for the listed half of a Transfer.
 */
export function useGoalSelectAllKeys(): (goalId: GoalId) => Promise<string[]> {
  const { client } = useDatabase();
  return useCallback(
    async (goalId) => (await listGoalEntryKeys(client, goalId)).map(selectionKeyOf),
    [client],
  );
}
