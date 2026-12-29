/** "Restore both" and "Restore without" name only the link that was lost unasked (#700). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { entryTarget, lunch } from './helpers/bin-app';
import {
  budgetTarget,
  BUDGET,
  GOAL,
  goalTarget,
  liveGoal,
  openLostLinkBin,
  says,
} from './helpers/lost-link-bin';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const GOAL_LOST = 'Entry restored. Its link to the goal was removed.';
const ROW = 'Lunch e1';
const BUDGET_ASKED = 'Budget is in Recently Deleted';
const GOAL_ASKED = 'Goal is in Recently Deleted';
const withBudget = entryTarget(lunch('e1', { manualBudgetId: BUDGET }));
const withGoal = entryTarget(lunch('e1', { goalId: GOAL }));
const withBoth = entryTarget(lunch('e1', { manualBudgetId: BUDGET, goalId: GOAL }));
const linked = (b: string | null, g: string | null) => [{ a: 'default', b, g }];

describe('a Restore with a choice about a deleted Budget or Goal', () => {
  it('"Restore both" with the Budget says "Entry restored" alone', async () => {
    const app = await openLostLinkBin([withBudget, budgetTarget]);
    await app.restore(ROW);
    await app.choose(BUDGET_ASKED, 'Restore both');
    await says(ROW, 'Entry restored');
    expect(await app.links()).toEqual(linked('bud', null));
    expect(await app.binned()).toEqual([]);
  });

  it('"Restore both" with the Goal says "Entry restored" alone', async () => {
    const app = await openLostLinkBin([withGoal, goalTarget()]);
    await app.restore(ROW);
    await app.choose(GOAL_ASKED, 'Restore both');
    await says(ROW, 'Entry restored');
    expect(await app.links()).toEqual(linked(null, 'g1'));
    expect(await app.binned()).toEqual([]);
  });

  it('"Restore without budget" says "Entry restored" alone', async () => {
    const app = await openLostLinkBin([withBudget, budgetTarget]);
    await app.restore(ROW);
    await app.choose(BUDGET_ASKED, 'Restore without budget');
    await says(ROW, 'Entry restored');
    expect(await app.links()).toEqual(linked(null, null));
    expect(await app.binned()).toEqual(['Eating out']);
  });

  it('"Restore both" names the Goal whose currency changed before its delete', async () => {
    const app = await openLostLinkBin([withGoal, goalTarget('EUR')]);
    await app.restore(ROW);
    await app.choose(GOAL_ASKED, 'Restore both');
    await says(ROW, GOAL_LOST);
    expect(await app.links()).toEqual(linked(null, null));
    expect(await app.binned()).toEqual([]);
  });

  it('"Restore without budget" with an unfit Goal names only the Goal', async () => {
    const app = await openLostLinkBin([withBoth, budgetTarget], [liveGoal('EUR')]);
    await app.restore(ROW);
    await app.choose(BUDGET_ASKED, 'Restore without budget');
    await says(ROW, GOAL_LOST);
    expect(await app.links()).toEqual(linked(null, null));
    expect(await app.binned()).toEqual(['Eating out']);
  });

  it('"Restore without goal" with the Budget gone for good names only the Budget', async () => {
    const app = await openLostLinkBin([withBoth, goalTarget()]);
    await app.restore(ROW);
    await app.choose(GOAL_ASKED, 'Restore without goal');
    await says(ROW, 'Entry restored. Its link to the budget was removed.');
    expect(await app.links()).toEqual(linked(null, null));
    expect(await app.binned()).toEqual(['Holiday']);
  });
});
