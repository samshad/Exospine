import { parseGoalId, type Goal } from '../..';
import { day, standardEntry, USD } from '../../__tests__/standard-entry-fixtures';
import { m } from '../../__tests__/entry-fixtures';

function must<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error('fixture');
  return r.value;
}

export const goalId = (id: string) => must(parseGoalId(id));
export { day, m, standardEntry, USD };

/** A Goal of 1000.00 USD with no target date. */
export function goal(over: Partial<Goal> = {}): Goal {
  return {
    id: goalId('g1'),
    name: 'Emergency fund',
    currency: USD,
    targetAmount: m(100000),
    targetDate: null,
    colour: null,
    icon: null,
    emoji: null,
    isPinned: false,
    isArchived: false,
    sortOrder: 0,
    ...over,
  };
}
