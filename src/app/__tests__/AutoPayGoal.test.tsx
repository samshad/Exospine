import { GOAL_STOPPED_TEXT } from '@/components/domain/resolution-toast';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import { entrySeed } from '@/db/testing';
import { minorUnits } from '@/domain';
import type { GoalId } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stateOf, sub } from './helpers/auto-pay-rows';
import { openSchedule } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

const PAID_ONE = 'Paid 1 scheduled entry automatically.';

// 2026-12-12 11:00 in Halifax (the test device zone).
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const GOAL = testGoal({ id: 'g1' as GoalId }); // target 1000.00

/** A monthly contribution of `amount` minor units toward the Goal, due Dec 5. */
function contribution(amount: number) {
  const value = minorUnits(amount);
  if (!value.ok) throw new Error('fixture');
  return sub('c1', '2026-12-05', {
    goalId: 'g1',
    direction: 'inflow',
    amount: value.value,
  });
}

describe('auto-pay and the Goal stop (story 42)', () => {
  it('adds owner text 25 to the toast when a run reaches the Goal and ends its series', async () => {
    const app = openSchedule('/', [goalStatement(GOAL), ...entrySeed([contribution(100000)])]);
    expect(await screen.findByText(`${PAID_ONE} ${GOAL_STOPPED_TEXT}`)).toBeInTheDocument();
    expect(stateOf(await app.rows())).toEqual(['posted 2026-12-05']);
  });

  it('keeps the plain toast when the run leaves the Goal short', async () => {
    const app = openSchedule('/', [goalStatement(GOAL), ...entrySeed([contribution(50000)])]);
    expect(await screen.findByText(PAID_ONE)).toBeInTheDocument();
    expect(screen.queryByText(GOAL_STOPPED_TEXT, { exact: false })).toBeNull();
    expect(stateOf(await app.rows())).toEqual(['posted 2026-12-05', 'scheduled 2027-01-05']);
  });
});
