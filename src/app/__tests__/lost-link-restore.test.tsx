/** A single Restore says which link to a Budget or a Goal it removed (#700, L356 and L632). */
import { testTransfer } from '@/db/testing';
import type { AccountId, DeleteTarget } from '@/domain';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { entryTarget, lunch } from './helpers/bin-app';
import {
  budgetTarget,
  BUDGET,
  GOAL,
  goalTarget,
  liveBudget,
  liveGoal,
  onClosed,
  openLostLinkBin,
  says,
} from './helpers/lost-link-bin';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const BUDGET_LOST = 'Entry restored. Its link to the budget was removed.';
const GOAL_LOST = 'Entry restored. Its link to the goal was removed.';
const BOTH_LOST = 'Entry restored. Its links to the budget and the goal were removed.';
const ROW = 'Lunch e1';
const bare = (a: string) => [{ a, b: null, g: null }];

describe('a single Restore that loses a link', () => {
  it('L356: a closed Account, the Budget in Recently Deleted, another Account picked', async () => {
    const app = await openLostLinkBin([
      entryTarget(onClosed({ manualBudgetId: BUDGET })),
      budgetTarget,
    ]);
    await app.restore(ROW);
    await app.pickChequing();
    await says(ROW, BUDGET_LOST);
    expect(await app.links()).toEqual(bare('chq'));
    expect(await app.binned()).toEqual(['Eating out']);
  });

  it('L632: a CAD Entry whose live Goal is now EUR', async () => {
    const app = await openLostLinkBin(
      [entryTarget(lunch('e1', { goalId: GOAL }))],
      [liveGoal('EUR')],
    );
    await app.restore(ROW);
    await says(ROW, GOAL_LOST);
    expect(await app.links()).toEqual(bare('default'));
    expect(await app.binned()).toEqual([]);
  });

  it('both links lost: the Budget gone for good and the Goal in another currency', async () => {
    const app = await openLostLinkBin(
      [entryTarget(lunch('e1', { manualBudgetId: BUDGET, goalId: GOAL }))],
      [liveGoal('EUR')],
    );
    await app.restore(ROW);
    await says(ROW, BOTH_LOST);
    expect(await app.links()).toEqual(bare('default'));
  });

  it('both links lost on a picked Account', async () => {
    const app = await openLostLinkBin(
      [entryTarget(onClosed({ manualBudgetId: BUDGET, goalId: GOAL })), budgetTarget],
      [liveGoal('EUR')],
    );
    await app.restore(ROW);
    await app.pickChequing();
    await says(ROW, BOTH_LOST);
    expect(await app.links()).toEqual(bare('chq'));
  });

  it('a Transfer whose Goal no longer fits', async () => {
    const transfer: DeleteTarget = {
      type: 'transfer',
      halves: testTransfer('tg', 'chq' as AccountId, 'default' as AccountId, { goalId: GOAL }),
      fromName: 'Chequing',
      toName: 'Cash',
    };
    const app = await openLostLinkBin([transfer], [liveGoal('EUR')]);
    await app.restore('Chequing → Cash');
    await says('Chequing → Cash', 'Transfer restored. Its link to the goal was removed.');
    expect(await app.links()).toEqual([...bare('default'), ...bare('chq')]);
  });
});

describe('a single Restore that loses nothing says "Entry restored" alone', () => {
  it('a closed Account, the Goal in Recently Deleted in the same currency', async () => {
    const app = await openLostLinkBin([entryTarget(onClosed({ goalId: GOAL })), goalTarget()]);
    await app.restore(ROW);
    await app.pickChequing();
    await says(ROW, 'Entry restored');
    expect(await app.links()).toEqual([{ a: 'chq', b: null, g: 'g1' }]);
    expect(await app.binned()).toEqual(['Holiday']);
  });

  it('an Entry without links', async () => {
    const app = await openLostLinkBin([entryTarget(lunch('e1'))]);
    await app.restore(ROW);
    await says(ROW, 'Entry restored');
    expect(await app.links()).toEqual(bare('default'));
  });

  it('an Entry whose live Budget and Goal still fit', async () => {
    const app = await openLostLinkBin(
      [entryTarget(lunch('e1', { manualBudgetId: BUDGET, goalId: GOAL }))],
      [liveBudget, liveGoal()],
    );
    await app.restore(ROW);
    await says(ROW, 'Entry restored');
    expect(await app.links()).toEqual([{ a: 'default', b: 'bud', g: 'g1' }]);
  });
});
