/** A waiting or repeating Transfer keeps the Goal it is given, and counts it once paid (#704). */
import type { CivilDate, Entry } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { startGoalClock, stopGoalApp } from './helpers/goal-currency-app';
import {
  halves,
  openSaved,
  SAVED_HOLIDAY,
  savedTransfer,
  TAKE_CHOICE,
} from './helpers/saved-goal-transfer';

beforeEach(startGoalClock);
afterEach(stopGoalApp);

const DUE = '2026-12-20' as CivilDate;
const waiting = (over: Partial<Entry> = {}) =>
  savedTransfer({
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: DUE,
    dueOn: DUE,
    ...over,
  });

const BY_STATUS = `SELECT status, direction, due_on, goal_id, goal_takes_out FROM entries
  WHERE kind = 'transfer' ORDER BY due_on, direction`;

/** Picks Holiday and "Take out of goal" on the waiting Transfer and saves it. */
async function link(entries: readonly Entry[]) {
  const app = await openSaved(entries);
  await app.open();
  await app.goal('Holiday');
  await app.choose(TAKE_CHOICE);
  await app.press('Save');
  return app;
}

describe('A waiting Transfer that is given a Goal', () => {
  it('stores it on both halves, and Saved moves only once it is paid', async () => {
    const app = await link(waiting());
    expect(await app.rows()).toEqual(halves('goal-1', 1));
    expect(await app.saved()).toBe(SAVED_HOLIDAY);

    await app.open();
    expect(app.choice(TAKE_CHOICE)).toBeChecked();
    await app.press('Mark paid');
    expect(await app.saved()).toBe(SAVED_HOLIDAY - 1250);
  });

  it('gives the next repeating one the same Goal and direction', async () => {
    const app = await link(
      waiting({
        scheduleKind: 'repeating',
        repeatEvery: 1,
        repeatUnit: 'monthly',
        seriesId: 's1',
        seriesOn: DUE,
      }),
    );
    await app.open();
    await app.press('Mark paid');
    expect(screen.queryByRole('dialog')).toBeNull();
    const row = (status: string, direction: string, due: string) => ({
      status,
      direction,
      due_on: due,
      goal_id: 'goal-1',
      goal_takes_out: 1,
    });
    expect(await app.query(BY_STATUS)).toEqual([
      row('posted', 'inflow', DUE),
      row('posted', 'outflow', DUE),
      row('scheduled', 'inflow', '2027-01-20'),
      row('scheduled', 'outflow', '2027-01-20'),
    ]);
    // The next one waits, so only the paid one counts.
    expect(await app.saved()).toBe(SAVED_HOLIDAY - 1250);
  });
});
