// @vitest-environment node
import {
  type Budget,
  type BudgetId,
  type BudgetLimit,
  type CategoryId,
  type EntryId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  deleteBudgetStatements,
  listBudgetLinks,
  undoDeleteBudgetStatements,
} from '../repositories/budget-delete-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { getBudget, listBudgets } from '../repositories/budgets-repository';
import { getBinItem, listAllBinItems } from '../repositories/recently-deleted-repository';
import { payloadFromJson, payloadToJson } from '../repositories/recently-deleted-payload';
import { restoreStatements } from '../repositories/recently-deleted-restore';
import { migrate } from '../schema/migrate';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const bid = 'bud' as BudgetId;
const limit: BudgetLimit = {
  budgetId: bid,
  categoryId: 'cat-groceries' as CategoryId,
  limitAmount: 5000 as MinorUnits,
  limitShare: null,
};
const entry = (id: string, over = {}) => testEntry({ id: id as EntryId, ...over });
const open = async (budget: Budget, entries: ReturnType<typeof entry>[]) => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    budgetStatement(budget),
    {
      sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
        VALUES (?, ?, 5000, NULL, 1)`,
      params: [bid, limit.categoryId],
    },
    ...entries.map(createEntryStatement),
  ]);
};
const remove = async (budget: Budget, groupId = 'g1') => {
  const linked = await listBudgetLinks(client, budget.id);
  await client.transaction(
    deleteBudgetStatements(budget, [limit], linked, utcMillis(9000), groupId),
  );
};
const links = async (id: string) => {
  const e = await getEntry(client, id as EntryId);
  return { manual: e?.manualBudgetId, excluded: e?.excludedBudgetIds };
};
const binItem = async () => {
  const item = await getBinItem(client, 'g1:bud');
  if (item === null) throw new Error('missing bin item');
  return item;
};

/** Manual links on m1..m3 and an excluded id on x1..x2 (x2 also holds another id). */
const linked = [
  entry('m1', { manualBudgetId: bid }),
  entry('m2', { manualBudgetId: bid }),
  entry('x1', { excludedBudgetIds: [bid] }),
  entry('x2', { excludedBudgetIds: ['other', bid] }),
  entry('free'),
];
const manual = testBudget({ id: bid, kind: 'manual' });

describe('Budget delete writes (story 33)', () => {
  it('moves the Budget, its limits and one marker to Recently Deleted and clears every link in one write', async () => {
    await open(manual, linked);
    await remove(manual);

    expect(await listBudgets(client)).toEqual([]);
    expect(await getBudget(client, bid)).toBeNull();
    expect(await client.query('SELECT * FROM budget_category_limits')).toEqual([]);
    expect(await client.query('SELECT table_name, row_id FROM delete_markers')).toEqual([
      { table_name: 'budgets', row_id: 'bud' },
    ]);
    const [item] = await listAllBinItems(client);
    expect(item).toMatchObject({ itemType: 'budget', title: 'Groceries', itemId: 'bud' });
    expect(item?.payload).toMatchObject({
      type: 'budget',
      limits: [limit],
      manualEntryIds: ['m1', 'm2'],
      excludedEntryIds: ['x1', 'x2'],
    });
    expect(await links('m1')).toEqual({ manual: null, excluded: [] });
    expect(await links('x1')).toEqual({ manual: null, excluded: [] });
    expect(await links('x2')).toEqual({ manual: null, excluded: ['other'] });
    const stamp = await client.query<{ updated_at: number }>(
      "SELECT updated_at FROM entries WHERE id = 'm1'",
    );
    expect(stamp[0]?.updated_at).toBe(9000);
  });

  it('also clears an Entry linked after the read but before the write', async () => {
    await open(manual, linked);
    const read = await listBudgetLinks(client, bid);
    await client.transaction([
      createEntryStatement(entry('late-m', { manualBudgetId: bid })),
      createEntryStatement(entry('late-x', { excludedBudgetIds: ['other', bid] })),
    ]);
    await client.transaction(deleteBudgetStatements(manual, [limit], read, utcMillis(9000), 'g1'));

    expect(await links('late-m')).toEqual({ manual: null, excluded: [] });
    expect(await links('late-x')).toEqual({ manual: null, excluded: ['other'] });
    expect((await binItem()).payload).toMatchObject({ manualEntryIds: ['m1', 'm2'] });
  });

  it('leaves a listed Entry that no longer excludes the Budget untouched', async () => {
    await open(manual, linked);
    await client.transaction(
      deleteBudgetStatements(
        manual,
        [limit],
        { manualEntryIds: [], excludedEntryIds: ['free'] },
        utcMillis(9000),
        'g1',
      ),
    );
    const stamp = await client.query<{ updated_at: number }>(
      "SELECT updated_at FROM entries WHERE id = 'free'",
    );
    expect(stamp[0]?.updated_at).not.toBe(9000);
  });

  it('writes nothing when the Budget is already gone', async () => {
    await open(manual, linked);
    await remove(manual);
    await client.transaction([
      { sql: 'DELETE FROM recently_deleted', params: [] },
      { sql: "UPDATE entries SET manual_budget_id = 'bud' WHERE id = 'm1'", params: [] },
    ]);
    await client.transaction(
      deleteBudgetStatements(
        manual,
        [limit],
        { manualEntryIds: ['m1'], excludedEntryIds: [] },
        utcMillis(9500),
        'g2',
      ),
    );
    expect(await listAllBinItems(client)).toEqual([]);
    expect((await links('m1')).manual).toBe(bid);
  });

  it('changes nothing when the batch fails', async () => {
    await open(manual, linked);
    const { manualEntryIds, excludedEntryIds } = await listBudgetLinks(client, bid);
    await expect(
      client.transaction([
        ...deleteBudgetStatements(
          manual,
          [limit],
          { manualEntryIds, excludedEntryIds },
          utcMillis(9000),
          'g1',
        ),
        { sql: 'INSERT INTO no_such_table VALUES (1)', params: [] },
      ]),
    ).rejects.toBeDefined();
    expect(await listBudgets(client)).toHaveLength(1);
    expect((await links('m1')).manual).toBe(bid);
  });
});

/** The two ways back: Undo and a restore from Recently Deleted write the same rows (story 35). */
const ways = {
  Undo: async () =>
    client.transaction(undoDeleteBudgetStatements(await binItem(), utcMillis(5000))),
  'a restore from Recently Deleted': async () =>
    client.transaction(restoreStatements(await binItem(), utcMillis(5000))),
};

describe.each(Object.entries(ways))('%s of a Budget delete (story 35)', (_name, back) => {
  it('brings back the Budget, its limits and every link, and empties the bin item', async () => {
    await open(manual, linked);
    await remove(manual);
    await back();

    expect((await getBudget(client, bid))?.limits).toEqual([limit]);
    expect(await links('m1')).toEqual({ manual: bid, excluded: [] });
    expect(await links('x1')).toEqual({ manual: null, excluded: [bid] });
    expect((await links('x2')).excluded).toEqual(['other', bid]);
    expect(await links('free')).toEqual({ manual: null, excluded: [] });
    expect(await listAllBinItems(client)).toEqual([]);
  });

  it('skips an Entry that is gone, has another Manual Budget, or no longer fits', async () => {
    await open(manual, [
      entry('gone', { manualBudgetId: bid }),
      entry('taken', { manualBudgetId: bid }),
      entry('usd', { manualBudgetId: bid }),
      entry('book', { manualBudgetId: bid }),
      entry('side', { manualBudgetId: bid }),
      entry('ok', { manualBudgetId: bid }),
      entry('nobook', { manualBudgetId: bid }),
      entry('transfer', { manualBudgetId: bid, kind: 'transfer' }),
      entry('xusd', { excludedBudgetIds: [bid] }),
    ]);
    await remove(manual);
    await client.transaction([
      { sql: "DELETE FROM entries WHERE id = 'gone'", params: [] },
      { sql: "UPDATE entries SET manual_budget_id = 'other' WHERE id = 'taken'", params: [] },
      { sql: "UPDATE entries SET currency = 'USD' WHERE id IN ('usd', 'xusd')", params: [] },
      { sql: "UPDATE entries SET book_id = 'studio' WHERE id = 'book'", params: [] },
      // No stored Book reads as Home, so it still fits the Home Budget.
      { sql: "UPDATE entries SET book_id = NULL WHERE id = 'nobook'", params: [] },
      {
        sql: "UPDATE entries SET direction = 'inflow', category_id = NULL WHERE id = 'side'",
        params: [],
      },
    ]);
    await back();

    expect((await links('taken')).manual).toBe('other');
    expect((await links('gone')).manual).toBeUndefined();
    for (const id of ['usd', 'book', 'side', 'transfer'])
      expect((await links(id)).manual).toBeNull();
    expect((await links('xusd')).excluded).toEqual([]);
    expect((await links('ok')).manual).toBe(bid);
    expect((await links('nobook')).manual).toBe(bid);
  });

  it('does not add an excluded id twice, or to an Entry that already holds 100', async () => {
    await open(manual, [
      entry('twice', { excludedBudgetIds: [bid] }),
      entry('full', { excludedBudgetIds: [bid] }),
    ]);
    await remove(manual);
    const hundred = Array.from({ length: 100 }, (_, i) => `b${String(i)}`);
    await client.transaction([
      {
        sql: 'UPDATE entries SET excluded_budget_ids = ? WHERE id = ?',
        params: [JSON.stringify([bid]), 'twice'],
      },
      {
        sql: 'UPDATE entries SET excluded_budget_ids = ? WHERE id = ?',
        params: [JSON.stringify(hundred), 'full'],
      },
    ]);
    await back();

    expect((await links('twice')).excluded).toEqual([bid]);
    expect((await links('full')).excluded).toEqual(hundred);
  });

  it('keeps the links of an archived Budget (Archived state is ignored)', async () => {
    const archived = testBudget({ id: bid, kind: 'manual', isArchived: true });
    await open(archived, [entry('m1', { manualBudgetId: bid })]);
    await remove(archived);
    await back();

    expect((await listBudgets(client))[0]?.isArchived).toBe(true);
    expect((await links('m1')).manual).toBe(bid);
  });

  it('writes nothing when the bin item is already gone', async () => {
    await open(manual, linked);
    await remove(manual);
    const item = await binItem();
    await client.transaction([{ sql: 'DELETE FROM recently_deleted', params: [] }]);
    await client.transaction(
      back === ways.Undo
        ? undoDeleteBudgetStatements(item, utcMillis(5000))
        : restoreStatements(item, utcMillis(5000)),
    );
    expect(await listBudgets(client)).toEqual([]);
    expect((await links('m1')).manual).toBeNull();
  });
});

describe('Budget bin item payload', () => {
  it('reads back what it wrote, and refuses a damaged copy', async () => {
    await open(manual, linked);
    await remove(manual);
    const { payload } = await binItem();
    const text = payloadToJson(payload);
    expect(payloadFromJson(text)).toEqual(payload);
    expect(payloadFromJson(text.replace('"currency":"CAD"', '"currency":5'))).toBeNull();
    expect(payloadFromJson(text.replace('"limits":[', '"limits":[7,'))).toBeNull();
    expect(
      payloadFromJson(text.replace('"manualEntryIds":["m1","m2"]', '"manualEntryIds":3')),
    ).toBeNull();
  });
});
