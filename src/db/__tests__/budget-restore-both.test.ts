// @vitest-environment node
import {
  type AccountId,
  type BudgetId,
  type BudgetLimit,
  type CategoryId,
  EMPTY_CLOSE_PLAN,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { closeAccountStatements } from '../repositories/account-close-statements';
import { createAccountStatements } from '../repositories/accounts-repository';
import { deleteBudgetStatements } from '../repositories/budget-delete-repository';
import { getBudget } from '../repositories/budgets-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { planLinkChoice } from '../repositories/recently-deleted-link-restore';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import {
  deleteForeverStatements,
  planRestoreItem,
  restoreStatements,
} from '../repositories/recently-deleted-restore';
import { binAccount, binEntry } from '../testing/bin-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { migrate } from '../schema/migrate';
import { buildDeleteBundle } from '@/domain';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';

const bid = 'bud' as BudgetId;
const budget = testBudget({ id: bid, kind: 'manual' });
const limit: BudgetLimit = {
  budgetId: bid,
  categoryId: 'cat-groceries' as CategoryId,
  limitAmount: 5000 as MinorUnits,
  limitShare: null,
};
const NOW = utcMillis(9_000_000);

/** A Budget with one limit, an Entry linked to it and a live linked Entry; both then deleted (the Entry first). */
async function setup(accountId: AccountId | null = null) {
  const client = await createMemoryClient();
  await migrate(client);
  const entry = binEntry('e1', { accountId, manualBudgetId: bid });
  await client.transaction([
    budgetStatement(budget),
    {
      sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
        VALUES (?, ?, 5000, NULL, 1)`,
      params: [bid, limit.categoryId],
    },
    createEntryStatement(binEntry('live', { accountId: null, manualBudgetId: bid })),
    createEntryStatement(entry),
  ]);
  const entryBundle = buildDeleteBundle(
    [{ type: 'entry', entry, categoryName: null }],
    utcMillis(5000),
    'g1',
  );
  await client.transaction(deleteBundleStatements(entryBundle));
  await client.transaction(
    deleteBudgetStatements(
      budget,
      [limit],
      { manualEntryIds: ['live'], excludedEntryIds: [] },
      utcMillis(6000),
      'g2',
    ),
  );
  const database = { client };
  return { database, entryItem: 'g1:e1', budgetItem: 'g2:bud' };
}
const writeBin = (
  database: { client: Awaited<ReturnType<typeof createMemoryClient>> },
  statements: Parameters<Awaited<ReturnType<typeof createMemoryClient>>['transaction']>[0],
) => database.client.transaction(statements);

const link = async (database: Awaited<ReturnType<typeof setup>>['database'], id: string) =>
  (await getEntry(database.client, id as never))?.manualBudgetId;

describe('Entry whose Budget is in Recently Deleted (stories 88 to 90)', () => {
  it('asks: the plain restore is refused with the Budget choice', async () => {
    const { database, entryItem, budgetItem } = await setup();
    const planned = await planRestoreItem(database.client, entryItem, NOW);
    expect(planned.statements).toEqual([]);
    expect(planned.outcome).toEqual({
      kind: 'refused',
      check: {
        kind: 'budget-in-recently-deleted',
        budgetItemId: budgetItem,
        budgetName: 'Groceries',
      },
    });
  });

  it('Restore both puts the Budget, its limit, its links and the Entry back in one write', async () => {
    const { database, entryItem } = await setup();
    const { statements, outcome } = await planLinkChoice(
      'budget',
      'with',
      database.client,
      entryItem,
      NOW,
    );
    expect(outcome).toEqual({ kind: 'restored' });
    await writeBin(database, statements);

    expect((await getBudget(database.client, bid))?.budget.name).toBe('Groceries');
    expect(await database.client.query('SELECT budget_id FROM budget_category_limits')).toEqual([
      { budget_id: 'bud' },
    ]);
    expect(await link(database, 'e1')).toBe(bid);
    expect(await link(database, 'live')).toBe(bid);
    expect(await listAllBinItems(database.client)).toEqual([]);
  });

  it('Restore both is all or nothing: the Entry failing keeps the Budget in the bin too', async () => {
    const { database, entryItem } = await setup();
    const { statements } = await planLinkChoice('budget', 'with', database.client, entryItem, NOW);
    await writeBin(database, [
      {
        sql: `CREATE TRIGGER no_e1 BEFORE INSERT ON entries WHEN NEW.id = 'e1'
          BEGIN SELECT RAISE(ABORT, 'no'); END`,
      },
    ]);
    await expect(writeBin(database, statements)).rejects.toBeDefined();
    expect(await getBudget(database.client, bid)).toBeNull();
    expect(await getEntry(database.client, 'e1' as never)).toBeNull();
    expect(await listAllBinItems(database.client)).toHaveLength(2);
  });

  it('Restore without budget brings the Entry back unlinked and leaves the Budget in the bin', async () => {
    const { database, entryItem, budgetItem } = await setup();
    const { statements, outcome } = await planLinkChoice(
      'budget',
      'without',
      database.client,
      entryItem,
      NOW,
    );
    expect(outcome).toEqual({ kind: 'restored' });
    await writeBin(database, statements);

    expect(await link(database, 'e1')).toBeNull();
    expect(await getBudget(database.client, bid)).toBeNull();
    const [left] = await listAllBinItems(database.client);
    expect(left?.id).toBe(budgetItem);

    // Restoring the Budget later links back only the Entries it still lists.
    if (left === undefined) throw new Error('budget item missing');
    await writeBin(database, restoreStatements(left, NOW));
    expect(await link(database, 'e1')).toBeNull();
    expect(await link(database, 'live')).toBe(bid);
  });

  it('drops the link and reports it when the Budget is gone for good', async () => {
    const { database, entryItem, budgetItem } = await setup();
    const item = (await listAllBinItems(database.client)).find((i) => i.id === budgetItem);
    if (item === undefined) throw new Error('budget item missing');
    await writeBin(database, deleteForeverStatements(item, NOW));

    const planned = await planRestoreItem(database.client, entryItem, NOW);
    expect(planned.outcome).toEqual({ kind: 'restored', lost: { budget: 1, goal: 0 } });
    await writeBin(database, planned.statements);
    expect(await link(database, 'e1')).toBeNull();
  });

  it('Restore both falls back to the Entry alone when the Budget left the bin meanwhile', async () => {
    const { database, entryItem, budgetItem } = await setup();
    const item = (await listAllBinItems(database.client)).find((i) => i.id === budgetItem);
    if (item === undefined) throw new Error('budget item missing');
    await writeBin(database, deleteForeverStatements(item, NOW));
    const { statements, outcome } = await planLinkChoice(
      'budget',
      'with',
      database.client,
      entryItem,
      NOW,
    );
    expect(outcome).toEqual({ kind: 'restored', lost: { budget: 1, goal: 0 } });
    await writeBin(database, statements);
    expect(await link(database, 'e1')).toBeNull();
  });

  it('drops the link when a closed Account Entry goes to another Account while its Budget is in the bin', async () => {
    const closed = binAccount('a-closed');
    const open = binAccount('a-open');
    const { database, entryItem, budgetItem } = await setup(closed.id);
    await writeBin(database, [
      ...createAccountStatements(closed, null, utcMillis(1)),
      ...createAccountStatements(open, null, utcMillis(1)),
      ...closeAccountStatements(closed, null, EMPTY_CLOSE_PLAN, utcMillis(2), 'g'),
    ]);
    const planned = await planRestoreItem(database.client, entryItem, NOW, open.id);
    expect(planned.outcome).toEqual({ kind: 'restored', lost: { budget: 1, goal: 0 } });
    await writeBin(database, planned.statements);

    expect(await link(database, 'e1')).toBeNull();
    expect((await listAllBinItems(database.client)).map((item) => item.id)).toEqual([budgetItem]);
  });
});
