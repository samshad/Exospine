/** #704, plan condition 5: more taken out than was saved reads on every screen as a Withdrawal does. */
import {
  type CivilDate,
  type CurrencyCode,
  type Goal,
  type GoalEntry,
  type GoalId,
  goalRemaining,
  goalSaved,
  type MinorUnits,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { goalCardStats } from '../model/goal-card';
import { goalDetailBody } from '../model/goal-detail';
import { goalRowStatus } from '../model/manage-goals';

const CAD = 'CAD' as CurrencyCode;
const goal: Goal = {
  id: 'g1' as GoalId,
  name: 'Trip',
  currency: CAD,
  targetAmount: 100000 as MinorUnits,
  targetDate: null,
  colour: null,
  icon: null,
  emoji: null,
  isPinned: true,
  isArchived: false,
  sortOrder: 0,
};
const posted = (over: Partial<GoalEntry>): GoalEntry => ({
  goalId: 'g1',
  goalTakesOut: false,
  kind: 'standard',
  status: 'posted',
  direction: 'inflow',
  currency: CAD,
  amount: 30000 as MinorUnits,
  ...over,
});
const more = 50000 as MinorUnits;
const BY_WITHDRAWAL = [posted({}), posted({ direction: 'outflow', amount: more })];
const BY_TRANSFER = [
  posted({}),
  posted({ kind: 'transfer', goalTakesOut: true, direction: 'outflow', amount: more }),
  posted({ kind: 'transfer', goalTakesOut: true, direction: 'inflow', amount: more }),
];

function screens(entries: readonly GoalEntry[]) {
  const saved = goalSaved(goal, entries);
  const shown = { goal, saved, today: '2026-12-26' as CivilDate };
  return {
    saved,
    remaining: goalRemaining(goal, saved),
    manage: goalRowStatus(goal, saved),
    cardSaved: goalCardStats({ ...shown, display: 'saved' }),
    cardLeft: goalCardStats({ ...shown, display: 'remaining' }),
    page: goalDetailBody({ ...shown, display: 'saved' }),
  };
}

describe('more taken out of a Goal than was saved', () => {
  it('reads as a Withdrawal of that size: card, Goal page, Manage, bar and Remaining', () => {
    const transfer = screens(BY_TRANSFER);
    expect(transfer.saved).toBe(-20000);
    expect(transfer).toEqual(screens(BY_WITHDRAWAL));
  });
});
