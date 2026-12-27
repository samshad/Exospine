import { testLoan } from '@/db/testing';
import { testGoal } from '@/db/testing/goal-fixture';
import type { CivilDate, Goal, GoalId, Loan, LoanId, MinorUnits } from '@/domain';
import { NOTHING_PINNED_TEXT } from '@/shared/lib/overview-card-texts';
import { describe, expect, it } from 'vitest';

import {
  GOALS_LOANS_CARD_ROWS,
  type GoalsLoansPick,
  pickGoalsLoans,
  pinnedGoals,
} from '../model/goals-loans-card';
import { NO_GOALS_OR_LOANS_TEXT, NOTHING_TO_SHOW_TEXT } from '../model/goal-text';

const TODAY = '2026-12-12' as CivilDate;
const goal = (id: string, over: Partial<Goal> = {}): Goal =>
  testGoal({ id: id as GoalId, name: id, ...over });
const loan = (id: string, over: Partial<Loan> = {}, settled = false) => ({
  loan: testLoan({ id: id as LoanId, name: id, ...over }),
  remaining: (settled ? 0 : 5000) as MinorUnits,
  settled,
});
const pick = (
  goals: Goal[],
  saved: number[],
  loans: ReturnType<typeof loan>[] = [],
): GoalsLoansPick => pickGoalsLoans({ goals, saved, loans, today: TODAY, display: 'remaining' });
const names = (picked: GoalsLoansPick) => picked.rows.map((row) => row.card.name);

describe('pinnedGoals', () => {
  it('keeps the pinned Goals in their order', () => {
    const goals = [goal('a'), goal('b', { isPinned: false }), goal('c')];
    expect(pinnedGoals(goals).map((g) => g.id)).toEqual(['a', 'c']);
  });
});

describe('pickGoalsLoans', () => {
  it('lists Goals, then Loans, each in the order given (story 49)', () => {
    const picked = pick([goal('g1'), goal('g2')], [0, 0], [loan('l1'), loan('l2')]);
    expect(names(picked)).toEqual(['g1', 'g2', 'l1', 'l2']);
    expect(picked.empty).toBeNull();
  });

  it('leaves out an unpinned Goal, a reached Goal and an unpinned or settled Loan (stories 49, 58)', () => {
    const goals = [goal('g1'), goal('off', { isPinned: false }), goal('done')];
    const picked = pick(
      goals,
      [0, 100000],
      [loan('l1'), loan('off', { isPinned: false }), loan('paid', {}, true)],
    );
    expect(names(picked)).toEqual(['g1', 'l1']);
  });

  it('caps at five rows and counts the rest (story 53)', () => {
    const goals = ['a', 'b', 'c'].map((id) => goal(id));
    const picked = pick(goals, [0, 0, 0], [loan('l1'), loan('l2'), loan('l3')]);
    expect(GOALS_LOANS_CARD_ROWS).toBe(5);
    expect(picked.rows).toHaveLength(5);
    expect(picked.more).toBe(1);
  });

  it('says there are no goals or loans when none is open (story 55)', () => {
    expect(pick([], []).empty).toBe(NO_GOALS_OR_LOANS_TEXT);
  });

  it('says nothing is pinned when open items exist but none is pinned (story 56)', () => {
    const picked = pick([goal('g', { isPinned: false })], [], [loan('l', { isPinned: false })]);
    expect(picked.empty).toBe(NOTHING_PINNED_TEXT);
  });

  it('says nothing to show when every pinned item is reached or settled (story 57)', () => {
    const picked = pick([goal('g')], [100000], [loan('l', {}, true)]);
    expect(picked.rows).toEqual([]);
    expect(picked.empty).toBe(NOTHING_TO_SHOW_TEXT);
  });
});
