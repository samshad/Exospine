import type { CivilDate, CurrencyCode, Goal, GoalId, MinorUnits } from '@/domain';

import type { Statement } from '../client/db-client';
import { GOAL_EDIT_COLUMNS, goalEditParams } from '../repositories/goal-row';
import { placeholders } from '../repositories/sql-fragment';

/** A valid open pinned Goal in CAD with a 1000.00 target and no date; override any field. */
export function testGoal(overrides: Partial<Goal> = {}): Goal {
  return {
    id: 'goal-1' as GoalId,
    name: 'Holiday',
    currency: 'CAD' as CurrencyCode,
    targetAmount: 100000 as MinorUnits,
    targetDate: null as CivilDate | null,
    colour: null,
    icon: null,
    emoji: null,
    isPinned: true,
    isArchived: false,
    sortOrder: 0,
    ...overrides,
  };
}

/**
 * One insert that stores the Goal exactly as given, for tests that need it already saved. Unlike a
 * real create it keeps `sortOrder`. Stored `created_at` and `updated_at` are 0.
 */
export function goalStatement(goal: Goal): Statement {
  return {
    sql: `INSERT INTO goals (id, ${GOAL_EDIT_COLUMNS.join(', ')}, is_archived, sort_order,
        created_at, updated_at)
      VALUES (?, ${placeholders(GOAL_EDIT_COLUMNS.length)}, ?, ?, 0, 0)`,
    params: [goal.id, ...goalEditParams(goal), goal.isArchived ? 1 : 0, goal.sortOrder],
  };
}
