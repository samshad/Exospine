/**
 * The Goal and the Contribution of the Auto-pay "beside" tests: 600.00 of the 1000.00 Goal is
 * saved, and a Contribution of 500.00, id `e1`, is due 5 Dec.
 */
import type { GoalId } from '@/domain';

import { goalStatement, testGoal } from '../../testing/goal-fixture';
import { amountOf, bill } from '../schedule-fixtures';
import { line } from './auto-pay-beside';

const goal = testGoal({ id: 'g1' as GoalId });

export const inflow = { direction: 'inflow' };

/** How `money` writes the 600.00 already saved. */
export const savedLine = line('Saved', 'posted', 60000, '2026-06-01', {
  direction: 'inflow',
  due: null,
});

/** `rows` are the Entries to seed; `more` is the Goal itself, stored ahead of them. */
export function goalSetUp() {
  const row = bill('e1', '2026-12-05', {
    title: 'Save',
    amount: amountOf(50000),
    goalId: goal.id,
    direction: 'inflow',
  });
  const before = bill('done', '2026-06-01', {
    title: 'Saved',
    goalId: goal.id,
    direction: 'inflow',
    amount: amountOf(60000),
    status: 'posted',
    scheduleKind: null,
    dueOn: null,
    repeatEvery: null,
    repeatUnit: null,
    seriesId: null,
    seriesDay: null,
  });
  return { rows: [before, row], more: [goalStatement(goal)] };
}
