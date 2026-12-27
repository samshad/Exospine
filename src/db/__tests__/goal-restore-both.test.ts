// @vitest-environment node
import { buildDeleteBundle, type BudgetId, type EntryId, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import { deleteBudgetStatements } from '../repositories/budget-delete-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { deleteGoalStatements } from '../repositories/goal-delete-repository';
import { getGoal } from '../repositories/goals-repository';
import {
  planRestoreWithBudget,
  planRestoreWithGoal,
  planRestoreWithoutBudget,
  planRestoreWithoutGoal,
} from '../repositories/recently-deleted-link-restore';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { migrate } from '../schema/migrate';
import { binEntry } from '../testing/bin-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { createMemoryClient } from '../testing/memory-client';

const goal = testGoal();
const bid = 'bud' as BudgetId;
const NOW = utcMillis(9_000_000);

/** A Goal and an Entry on it; the Entry is deleted first, then the Goal (and a Budget when asked). */
async function setup(withBudget = false) {
  const client = await createMemoryClient();
  await migrate(client);
  const entry = binEntry('e1', {
    accountId: null,
    goalId: goal.id,
    manualBudgetId: withBudget ? bid : null,
  });
  await client.transaction([
    goalStatement(goal),
    ...(withBudget ? [budgetStatement(testBudget({ id: bid, kind: 'manual' }))] : []),
    createEntryStatement(entry),
  ]);
  const bundle = buildDeleteBundle(
    [{ type: 'entry', entry, categoryName: null }],
    utcMillis(5000),
    'g1',
  );
  await client.transaction(deleteBundleStatements(bundle));
  await client.transaction(deleteGoalStatements(goal, [], utcMillis(6000), 'g2'));
  if (withBudget) {
    const budget = testBudget({ id: bid, kind: 'manual' });
    const none = { manualEntryIds: [], excludedEntryIds: [] };
    await client.transaction(deleteBudgetStatements(budget, [], none, utcMillis(7000), 'g3'));
  }
  return { client, entryItem: 'g1:e1', goalItem: 'g2:goal-1', budgetItem: 'g3:bud' };
}
type Client = Awaited<ReturnType<typeof setup>>['client'];
const goalOf = async (client: Client) => (await getEntry(client, 'e1' as EntryId))?.goalId;
const binIds = async (client: Client) => (await listAllBinItems(client)).map((i) => i.id);

describe('Entry whose Goal is in Recently Deleted (story 47)', () => {
  it('asks: the plain restore is refused with the Goal choice', async () => {
    const { client, entryItem, goalItem } = await setup();
    const planned = await planRestoreItem(client, entryItem, NOW);
    expect(planned.statements).toEqual([]);
    expect(planned.outcome).toEqual({
      kind: 'refused',
      check: { kind: 'goal-in-recently-deleted', goalItemId: goalItem, goalName: 'Holiday' },
    });
  });

  it('Restore both puts the Goal and the Entry back in one write', async () => {
    const { client, entryItem } = await setup();
    const { statements, outcome } = await planRestoreWithGoal(client, entryItem, NOW);
    expect(outcome).toEqual({ kind: 'restored' });
    await client.transaction(statements);
    expect((await getGoal(client, goal.id))?.name).toBe('Holiday');
    expect(await goalOf(client)).toBe(goal.id);
    expect(await binIds(client)).toEqual([]);
  });

  it('Restore both is all or nothing: the Entry failing keeps the Goal in the bin too', async () => {
    const { client, entryItem } = await setup();
    const { statements } = await planRestoreWithGoal(client, entryItem, NOW);
    await client.transaction([
      {
        sql: `CREATE TRIGGER no_e1 BEFORE INSERT ON entries WHEN NEW.id = 'e1'
          BEGIN SELECT RAISE(ABORT, 'no'); END`,
      },
    ]);
    await expect(client.transaction(statements)).rejects.toBeDefined();
    expect(await getGoal(client, goal.id)).toBeNull();
    expect(await binIds(client)).toHaveLength(2);
  });

  it('Restore without goal clears the link in the write and leaves the Goal in the bin', async () => {
    const { client, entryItem, goalItem } = await setup();
    const { statements, outcome } = await planRestoreWithoutGoal(client, entryItem, NOW);
    expect(outcome).toEqual({ kind: 'restored' });
    await client.transaction(statements);
    expect(await goalOf(client)).toBeNull();
    expect(await getGoal(client, goal.id)).toBeNull();
    expect(await binIds(client)).toEqual([goalItem]);
  });
});

describe('Budget and Goal both in Recently Deleted (B26)', () => {
  it('reports the Budget first', async () => {
    const { client, entryItem, budgetItem } = await setup(true);
    const { outcome } = await planRestoreItem(client, entryItem, NOW);
    expect(outcome).toMatchObject({ kind: 'refused', check: { budgetItemId: budgetItem } });
  });

  it('Restore both for the Budget keeps the Entry in the bin and the Goal question follows', async () => {
    const { client, entryItem, goalItem, budgetItem } = await setup(true);
    const first = await planRestoreWithBudget(client, entryItem, NOW);
    expect(first.outcome).toMatchObject({ kind: 'refused', check: { goalItemId: goalItem } });
    await client.transaction(first.statements);
    expect((await binIds(client)).sort()).toEqual([entryItem, goalItem].sort());
    expect(await binIds(client)).not.toContain(budgetItem);

    const second = await planRestoreWithGoal(client, entryItem, NOW);
    expect(second.outcome).toEqual({ kind: 'restored' });
    await client.transaction(second.statements);
    const entry = await getEntry(client, 'e1' as EntryId);
    expect(entry).toMatchObject({ goalId: goal.id, manualBudgetId: bid });
    expect(await binIds(client)).toEqual([]);
  });

  it('Restore without budget remembers the answer, then the Goal answer restores the Entry', async () => {
    const { client, entryItem, goalItem } = await setup(true);
    const first = await planRestoreWithoutBudget(client, entryItem, NOW);
    expect(first.outcome).toMatchObject({ kind: 'refused', check: { goalItemId: goalItem } });
    await client.transaction(first.statements);

    const second = await planRestoreWithoutGoal(client, entryItem, NOW);
    expect(second.outcome).toEqual({ kind: 'restored' });
    await client.transaction(second.statements);
    expect(await getEntry(client, 'e1' as EntryId)).toMatchObject({
      goalId: null,
      manualBudgetId: null,
    });
    expect((await binIds(client)).sort()).toEqual(['g2:goal-1', 'g3:bud']);
  });
});
