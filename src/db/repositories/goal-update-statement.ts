import type { Goal, UtcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import { GOAL_EDIT_COLUMNS, goalEditParams } from './goal-row';
import { goalEntriesWhere } from './goals-repository';
import { SET_STAMP } from './sql-fragment';

/**
 * Changes only what the editor shows; order and archive state stay. A Goal with a linked Entry (the
 * rule of the lock) keeps its stored currency, and its stored target with it: an amount typed for
 * another currency is a different amount.
 */
export function updateGoalStatement(goal: Goal, now: UtcMillis): Statement {
  const linked = goalEntriesWhere(goal.id);
  // Both CASEs read the stored row, so the order of the columns does not matter.
  const locked = `currency <> ? AND EXISTS (SELECT 1 FROM entries e WHERE ${linked.sql})`;
  const values = goalEditParams(goal);
  const sets = GOAL_EDIT_COLUMNS.map((column) =>
    column === 'currency' || column === 'target_amount'
      ? `${column} = CASE WHEN ${locked} THEN ${column} ELSE ? END`
      : `${column} = ?`,
  );
  const params = GOAL_EDIT_COLUMNS.flatMap((column, at) => {
    const value = values[at] ?? null;
    return column === 'currency' || column === 'target_amount'
      ? [goal.currency, ...linked.params, value]
      : [value];
  });
  return {
    sql: `UPDATE goals SET ${sets.join(', ')}, ${SET_STAMP} WHERE id = ?`,
    params: [...params, now, goal.id],
  };
}
