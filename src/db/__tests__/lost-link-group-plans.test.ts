// @vitest-environment node
// "Restore all" and the Undo of a delete count the items that come back without a link (#700).
import { describe, expect, it } from 'vitest';

import { planRestoreGroup } from '../repositories/recently-deleted-restore';
import { planUndoGroup } from '../repositories/recently-deleted-undo-group';
import {
  BUDGET,
  CLOSED,
  GOAL,
  linked,
  NOW,
  openLinks,
  OTHER_GOAL,
  transferPair,
} from './lost-link-setup';

type App = Awaited<ReturnType<typeof openLinks>>;
const none = { goalId: null, manualBudgetId: null };

describe('Restore all', () => {
  it('counts an unfit Goal among three, and not the one that stays in the bin', async () => {
    const rows = [
      linked('e1', { goalId: OTHER_GOAL, manualBudgetId: null }),
      linked('e2', { manualBudgetId: null }),
      linked('e3', none),
      linked('kept', { accountId: CLOSED, goalId: OTHER_GOAL, manualBudgetId: null }),
    ];
    const app = await openLinks(rows);
    await app.remove(rows);
    await app.closeAccount();
    await app.goalToEuro(OTHER_GOAL);
    const plan = await planRestoreGroup(app.client, 'g1', NOW);
    expect(plan).toMatchObject({ restored: 3, kept: 1 });
    expect(plan.lost).toStrictEqual({ budget: 0, goal: 1 });
    await app.write(plan);
    expect(await app.links('e1')).toStrictEqual({ goal: null, budget: null });
    expect(await app.links('e2')).toStrictEqual({ goal: GOAL, budget: null });
    expect(await app.links('kept')).toBeNull();
  });

  it('counts both kinds with their own numbers', async () => {
    const rows = [
      linked('e1', { goalId: OTHER_GOAL }),
      linked('e2', { goalId: null }),
      linked('e3', { goalId: OTHER_GOAL }),
    ];
    const app = await openLinks(rows);
    await app.remove(rows);
    await app.binBudget();
    await app.forGood(BUDGET);
    await app.goalToEuro(OTHER_GOAL);
    const plan = await planRestoreGroup(app.client, 'g1', NOW);
    expect(plan.restored).toBe(3);
    expect(plan.lost).toStrictEqual({ budget: 3, goal: 2 });
    await app.write(plan);
    for (const id of ['e1', 'e2', 'e3']) {
      expect(await app.links(id)).toStrictEqual({ goal: null, budget: null });
    }
  });

  it('counts a Transfer as one item', async () => {
    const halves = transferPair();
    const app = await openLinks(halves);
    await app.remove(halves, true);
    await app.goalToEuro();
    const plan = await planRestoreGroup(app.client, 'g1', NOW);
    expect(plan.restored).toBe(1);
    expect(plan.lost).toStrictEqual({ budget: 0, goal: 1 });
  });

  it('has no lost member when every link fits', async () => {
    const rows = [linked('e1'), linked('e2', none)];
    const app = await openLinks(rows);
    await app.remove(rows);
    const plan = await planRestoreGroup(app.client, 'g1', NOW);
    expect(plan.restored).toBe(2);
    expect(plan).not.toHaveProperty('lost');
    await app.write(plan);
    expect(await app.links('e1')).toStrictEqual({ goal: GOAL, budget: BUDGET });
  });
});

describe('the Undo of a delete', () => {
  it('loses the link to a Budget in Recently Deleted: one Entry', async () => {
    const rows = [linked('e1', { goalId: null })];
    const app = await openLinks(rows);
    await app.remove(rows);
    await app.binBudget();
    const plan = await planUndoGroup(app.client, 'g1', NOW);
    expect(plan.lost).toStrictEqual({ budget: 1, goal: 0 });
    await app.write(plan);
    expect(await app.links('e1')).toStrictEqual({ goal: null, budget: null });
    expect(await app.binned('g2:bud')).not.toBeNull();
  });

  it.each([
    ['live', () => Promise.resolve()],
    ['in Recently Deleted', (app: App) => app.binGoal('EUR')],
    [
      'deleted for good',
      async (app: App) => {
        await app.binGoal('EUR');
        await app.forGood(GOAL);
      },
    ],
  ])('loses the link to a Goal of another currency that is %s', async (_name, meanwhile) => {
    const rows = [linked('e1', { manualBudgetId: null })];
    const app = await openLinks(rows);
    await app.remove(rows);
    await app.goalToEuro();
    await meanwhile(app);
    const plan = await planUndoGroup(app.client, 'g1', NOW);
    expect(plan.lost).toStrictEqual({ budget: 0, goal: 1 });
    await app.write(plan);
    expect(await app.links('e1')).toStrictEqual({ goal: null, budget: null });
  });

  it('counts several Entries by kind', async () => {
    const rows = [
      linked('e1', { goalId: OTHER_GOAL }),
      linked('e2', { goalId: OTHER_GOAL, manualBudgetId: null }),
      linked('e3', { manualBudgetId: null }),
    ];
    const app = await openLinks(rows);
    await app.remove(rows);
    await app.binBudget();
    await app.goalToEuro(OTHER_GOAL);
    const plan = await planUndoGroup(app.client, 'g1', NOW);
    expect(plan.lost).toStrictEqual({ budget: 1, goal: 2 });
    await app.write(plan);
    expect(await app.links('e1')).toStrictEqual({ goal: null, budget: null });
    expect(await app.links('e2')).toStrictEqual({ goal: null, budget: null });
    expect(await app.links('e3')).toStrictEqual({ goal: GOAL, budget: null });
  });

  it('has no lost member when nothing is lost', async () => {
    const rows = [linked('e1'), linked('e2', none)];
    const app = await openLinks(rows);
    await app.remove(rows);
    const plan = await planUndoGroup(app.client, 'g1', NOW);
    expect(plan).not.toHaveProperty('lost');
    await app.write(plan);
    expect(await app.links('e1')).toStrictEqual({ goal: GOAL, budget: BUDGET });
  });
});
