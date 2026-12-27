import type { Goal, GoalId, UtcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import { GOAL_EDIT_COLUMNS, goalEditParams } from './goal-row';
import { updateGoalStatement } from './goal-update-statement';
import { reorderStatements } from './reorder-statements';
import { archiveFlagStatement, placeholders } from './sql-fragment';

/**
 * The new Goal lands last in Plan order, whatever `sortOrder` it carries; it starts open. Sent again
 * after its answer was lost, it lands without touching the row that is there. `WHERE true` lets
 * SQLite read `ON CONFLICT` after a `SELECT`.
 */
export function createGoalStatement(goal: Goal, now: UtcMillis): Statement {
  return {
    sql: `INSERT INTO goals (id, ${GOAL_EDIT_COLUMNS.join(', ')}, is_archived, sort_order, created_at, updated_at)
      SELECT ?, ${placeholders(GOAL_EDIT_COLUMNS.length)}, 0, COALESCE(MAX(sort_order), -1) + 1, ?, ?
      FROM goals
      WHERE true
      ON CONFLICT(id) DO NOTHING`,
    params: [goal.id, ...goalEditParams(goal), now, now],
  };
}

export { updateGoalStatement };

export const archiveGoalStatement = (goalId: GoalId, now: UtcMillis): Statement =>
  archiveFlagStatement('goals', goalId, true, now);

export const unarchiveGoalStatement = (goalId: GoalId, now: UtcMillis): Statement =>
  archiveFlagStatement('goals', goalId, false, now);

/** One update per Goal whose place changed; `orderedIds` is the new Manage order. */
export function reorderGoalsStatements(
  current: readonly Goal[],
  orderedIds: readonly GoalId[],
  now: UtcMillis,
): Statement[] {
  return reorderStatements('goals', current, orderedIds, now);
}
