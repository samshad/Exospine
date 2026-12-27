import { skipToken, useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import type { Goal, GoalId } from '@/domain';

import {
  getGoal,
  type GoalSavedTotals,
  goalSavedTotals,
  lastContribution,
  type LastContribution,
  listArchivedGoals,
  listGoals,
} from '../repositories/goals-repository';
import type { ReadClient } from '../client/db-client';
import { useDatabase } from './database-context';
import { queryKeys } from './query-keys';

/**
 * The open Goals in Plan order. Off while `enabled` is false (a screen that needs them only
 * sometimes); not with `skipToken`, as in `useLoanRead`.
 */
export function useGoals(enabled = true): UseQueryResult<Goal[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.goals,
    queryFn: () => listGoals(client),
    enabled,
    staleTime: 0,
  });
}

/** Only the archived Goals. Off while `enabled` is false. */
export function useArchivedGoals(enabled = true): UseQueryResult<Goal[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: [...queryKeys.goals, 'archived'],
    queryFn: () => listArchivedGoals(client),
    enabled,
    staleTime: 0,
  });
}

/** One Goal; `null` data means it is gone. Off while `id` is null (a bad address). */
export function useGoal(id: GoalId | null): UseQueryResult<Goal | null> {
  const { client } = useDatabase();
  return useQuery({
    // null: a key of its own, never read and never the list's cache entry.
    queryKey: id === null ? [...queryKeys.goals, null] : queryKeys.goal(id),
    queryFn: id === null ? skipToken : () => getGoal(client, id),
  });
}

/** The one query of a Goal's Saved totals, so the single and list hooks share a cache key. */
function goalSavedQuery(client: ReadClient, goal: Pick<Goal, 'id' | 'currency'>) {
  return {
    queryKey: queryKeys.goalSavedOf(goal.id, goal.currency),
    queryFn: () => goalSavedTotals(client, goal),
  };
}

/** Saved and the Contribution count of a Goal; every Entry write refreshes it. */
export function useGoalSavedTotals(
  goal: Pick<Goal, 'id' | 'currency'>,
): UseQueryResult<GoalSavedTotals> {
  const { client } = useDatabase();
  return useQuery(goalSavedQuery(client, goal));
}

/**
 * The Saved totals of many Goals, for lists: one `useQueries` call, results in the order of `goals`,
 * each with its own loading and failed state. It shares the cache of `useGoalSavedTotals`.
 */
export function useGoalSavedTotalsList(
  goals: readonly Pick<Goal, 'id' | 'currency'>[],
): UseQueryResult<GoalSavedTotals>[] {
  const { client } = useDatabase();
  return useQueries({
    queries: goals.map((goal) => goalSavedQuery(client, goal)),
  });
}

/** What the last Contribution to a Goal tells the "Add Contribution" chip; `null` data means none. */
export function useLastContribution(goalId: GoalId): UseQueryResult<LastContribution | null> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: queryKeys.lastContribution(goalId),
    queryFn: () => lastContribution(client, goalId),
  });
}
