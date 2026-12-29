// @vitest-environment node
// A Restore reports the links the rows come back without (#700): the report equals the stored rows.
import { describe, expect, it } from 'vitest';

import { type LinkKind, planLinkChoice } from '../repositories/recently-deleted-link-restore';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import {
  BUDGET,
  CLOSED,
  GOAL,
  linked,
  NOW,
  OPEN,
  openLinks,
  transferPair,
} from './lost-link-setup';

type App = Awaited<ReturnType<typeof openLinks>>;
const ITEM = 'g1:e1';
const NOTHING_LOST = { kind: 'restored' };
const restored = (budget: number, goal: number) => ({ kind: 'restored', lost: { budget, goal } });

/** `e1`, deleted first; `meanwhile` then happens to its links. */
async function deleted(
  meanwhile: (app: App) => Promise<unknown>,
  over: Parameters<typeof linked>[1] = {},
) {
  const row = linked('e1', over);
  const app = await openLinks([row]);
  await app.remove([row]);
  await meanwhile(app);
  return app;
}

const budgetGone = async (app: App) => {
  await app.binBudget();
  await app.forGood(BUDGET);
};
const goalGone = async (app: App) => {
  await app.binGoal();
  await app.forGood(GOAL);
};

describe('the single Restore', () => {
  it('L356: on a picked Account, a Budget in Recently Deleted is lost and stays there', async () => {
    const app = await deleted(
      async (a) => {
        await a.closeAccount();
        await a.binBudget();
      },
      { accountId: CLOSED, goalId: null },
    );
    const plan = await planRestoreItem(app.client, ITEM, NOW, OPEN);
    expect(plan.outcome).toStrictEqual(restored(1, 0));
    await app.write(plan);
    expect(await app.links('e1')).toStrictEqual({ goal: null, budget: null });
    expect(await app.binned('g2:bud')).not.toBeNull();
    expect(await app.binned(ITEM)).toBeNull();
  });

  it.each([
    ['the Budget is deleted for good', budgetGone, restored(1, 0), { goal: GOAL, budget: null }],
    ['the Goal is deleted for good', goalGone, restored(0, 1), { goal: null, budget: BUDGET }],
    [
      'the Goal is live in another currency',
      (a: App) => a.goalToEuro(),
      restored(0, 1),
      { goal: null, budget: BUDGET },
    ],
    [
      'both links are gone',
      async (a: App) => {
        await budgetGone(a);
        await a.goalToEuro();
      },
      restored(1, 1),
      { goal: null, budget: null },
    ],
  ])('when %s', async (_name, meanwhile, outcome, stored) => {
    const app = await deleted(meanwhile);
    const plan = await planRestoreItem(app.client, ITEM, NOW);
    expect(plan.outcome).toStrictEqual(outcome);
    await app.write(plan);
    expect(await app.links('e1')).toStrictEqual(stored);
  });

  it('keeps a Goal in Recently Deleted in the same currency on a picked Account', async () => {
    const app = await deleted(
      async (a) => {
        await a.closeAccount();
        await a.binGoal();
      },
      { accountId: CLOSED, manualBudgetId: null },
    );
    const plan = await planRestoreItem(app.client, ITEM, NOW, OPEN);
    expect(plan.outcome).toStrictEqual(NOTHING_LOST);
    await app.write(plan);
    expect(await app.links('e1')).toStrictEqual({ goal: GOAL, budget: null });
  });

  it.each([
    ['an Entry without links', { goalId: null, manualBudgetId: null }],
    ['an Entry whose links still fit', {}],
  ])('says nothing about %s', async (_name, over) => {
    const app = await deleted(() => Promise.resolve(), over);
    const plan = await planRestoreItem(app.client, ITEM, NOW);
    expect(plan.outcome).toStrictEqual(NOTHING_LOST);
    await app.write(plan);
    const { goalId, manualBudgetId } = linked('e1', over);
    expect(await app.links('e1')).toStrictEqual({ goal: goalId, budget: manualBudgetId });
  });
});

describe('Restore both and Restore without', () => {
  it.each<[string, (a: App) => Promise<unknown>, LinkKind]>([
    ['Budget', (a: App) => a.binBudget(), 'budget'],
    ['Goal', (a: App) => a.binGoal(), 'goal'],
  ])('Restore both of the %s loses nothing', async (_name, meanwhile, link) => {
    const app = await deleted(meanwhile);
    const plan = await planLinkChoice(link, 'with', app.client, ITEM, NOW);
    expect(plan.outcome).toStrictEqual(NOTHING_LOST);
    await app.write(plan);
    expect(await app.links('e1')).toStrictEqual({ goal: GOAL, budget: BUDGET });
  });

  it('Restore both names a Goal whose currency changed before its delete', async () => {
    const app = await deleted(async (a) => {
      await a.goalToEuro();
      await a.binGoal('EUR');
    });
    const plan = await planLinkChoice('goal', 'with', app.client, ITEM, NOW);
    expect(plan.outcome).toStrictEqual(restored(0, 1));
    await app.write(plan);
    expect(await app.links('e1')).toStrictEqual({ goal: null, budget: BUDGET });
    expect(await app.binned('g3:goal-1')).toBeNull();
  });

  it('Restore both of the Budget names the other link, an unfit Goal', async () => {
    const app = await deleted(async (a) => {
      await a.binBudget();
      await a.goalToEuro();
    });
    const plan = await planLinkChoice('budget', 'with', app.client, ITEM, NOW);
    expect(plan.outcome).toStrictEqual(restored(0, 1));
    await app.write(plan);
    expect(await app.links('e1')).toStrictEqual({ goal: null, budget: BUDGET });
  });

  it('Restore both of the Goal names the other link, a Budget gone for good', async () => {
    const app = await deleted(async (a) => {
      await budgetGone(a);
      await a.binGoal();
    });
    const plan = await planLinkChoice('goal', 'with', app.client, ITEM, NOW);
    expect(plan.outcome).toStrictEqual(restored(1, 0));
    await app.write(plan);
    expect(await app.links('e1')).toStrictEqual({ goal: GOAL, budget: null });
  });

  it.each<
    [
      string,
      (a: App) => Promise<unknown>,
      LinkKind,
      unknown,
      { goal: string | null; budget: string | null },
    ]
  >([
    [
      'budget does not report the link the person left',
      (a: App) => a.binBudget(),
      'budget',
      NOTHING_LOST,
      { goal: GOAL, budget: null },
    ],
    [
      'budget still reports an unfit Goal',
      async (a: App) => {
        await a.binBudget();
        await a.goalToEuro();
      },
      'budget',
      restored(0, 1),
      { goal: null, budget: null },
    ],
    [
      'goal does not report the Goal the person left',
      (a: App) => a.binGoal(),
      'goal',
      NOTHING_LOST,
      { goal: null, budget: BUDGET },
    ],
    [
      'goal still reports a Budget gone for good',
      async (a: App) => {
        await budgetGone(a);
        await a.binGoal();
      },
      'goal',
      restored(1, 0),
      { goal: null, budget: null },
    ],
  ])('Restore without %s', async (_name, meanwhile, link, outcome, stored) => {
    const app = await deleted(meanwhile);
    const plan = await planLinkChoice(link, 'without', app.client, ITEM, NOW);
    expect(plan.outcome).toStrictEqual(outcome);
    await app.write(plan);
    expect(await app.links('e1')).toStrictEqual(stored);
  });
});

describe('a Transfer', () => {
  it('counts 1 when the Goal of both halves no longer fits', async () => {
    const halves = transferPair();
    const app = await openLinks(halves);
    await app.remove(halves, true);
    await app.goalToEuro();
    const plan = await planRestoreItem(app.client, 'g1:tg', NOW);
    expect(plan.outcome).toStrictEqual(restored(0, 1));
    await app.write(plan);
    expect(await app.links('tg-out')).toMatchObject({ goal: null });
    expect(await app.links('tg-in')).toMatchObject({ goal: null });
  });

  it('counts 1 when the Goal is in Recently Deleted in another currency', async () => {
    const halves = transferPair();
    const app = await openLinks(halves);
    await app.remove(halves, true);
    await app.goalToEuro();
    await app.binGoal('EUR');
    const plan = await planRestoreItem(app.client, 'g1:tg', NOW);
    expect(plan.outcome).toStrictEqual(restored(0, 1));
    await app.write(plan);
    expect(await app.links('tg-out')).toMatchObject({ goal: null });
    expect(await app.links('tg-in')).toMatchObject({ goal: null });
  });

  it('never reports a Budget, and keeps what it stored', async () => {
    const halves = transferPair({ manualBudgetId: BUDGET });
    const app = await openLinks(halves);
    await app.remove(halves, true);
    await budgetGone(app);
    const plan = await planRestoreItem(app.client, 'g1:tg', NOW);
    expect(plan.outcome).toStrictEqual(NOTHING_LOST);
    await app.write(plan);
    expect(await app.links('tg-out')).toStrictEqual({ goal: GOAL, budget: BUDGET });
    expect(await app.links('tg-in')).toStrictEqual({ goal: GOAL, budget: BUDGET });
  });
});
