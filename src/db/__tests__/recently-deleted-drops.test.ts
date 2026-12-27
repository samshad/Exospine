// @vitest-environment node
import {
  type BookId,
  type BudgetId,
  type CategoryId,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  getBinItem,
  listAllBinItems,
  listRecentlyDeleted,
} from '../repositories/recently-deleted-repository';
import {
  deleteForeverStatements,
  emptyAllStatements,
  planApplyRetention,
  planPurgeExpired,
  purgeExpiredStatements,
} from '../repositories/recently-deleted-restore';
import { deleteBudgetStatements } from '../repositories/budget-delete-repository';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { countUsage } from '../repositories/usage-repository';
import {
  getRecentlyDeletedRetention,
  setRecentlyDeletedRetentionStatement,
} from '../repositories/settings-repository';
import {
  binEntry as entry,
  binned,
  DAY,
  markerRows,
  openBinDatabase as openDatabase,
  writeBin as write,
} from '../testing/bin-fixture';

const now = utcMillis(100 * DAY);

describe('Delete forever, Empty now and purge', () => {
  it('Delete forever writes one marker for the dropped item', async () => {
    const database = await openDatabase();
    const itemId = await binned(database, entry('e1'));
    const item = await getBinItem(database.client, itemId);
    if (item === null) throw new Error('item missing');

    await write(database, deleteForeverStatements(item, now));

    expect(await getBinItem(database.client, itemId)).toBeNull();
    expect((await markerRows(database, 'recently_deleted')).map((m) => m.row_id)).toEqual([itemId]);
  });

  it('Empty now drops every item with one marker each', async () => {
    const database = await openDatabase();
    await binned(database, entry('e1'));
    await binned(database, entry('e2'));

    await write(database, emptyAllStatements(await listAllBinItems(database.client), now));

    expect(await listAllBinItems(database.client)).toEqual([]);
    expect(await markerRows(database, 'recently_deleted')).toHaveLength(2);
  });

  it('purge drops expired items and writes no marker', async () => {
    const database = await openDatabase();
    await binned(database, entry('old'), 10 * DAY);
    await binned(database, entry('new'), 99 * DAY);

    const { statements, purged } = await planPurgeExpired(database.client, now);
    await write(database, statements);

    expect(purged).toBe(1);
    expect((await listAllBinItems(database.client)).map((i) => i.itemId)).toEqual(['new']);
    expect(await markerRows(database, 'recently_deleted')).toEqual([]);
    expect(purgeExpiredStatements([])).toEqual([]);
  });
});

describe('retention', () => {
  it('reads 30 by default and for a bad value, and a saved value after', async () => {
    const database = await openDatabase();
    expect(await getRecentlyDeletedRetention(database.client)).toBe(30);

    await write(database, [
      {
        sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, ?)',
        params: ['recentlyDeletedRetentionDays', '12', 1],
      },
    ]);
    expect(await getRecentlyDeletedRetention(database.client)).toBe(30);

    await write(database, [setRecentlyDeletedRetentionStatement(15, utcMillis(1))]);
    expect(await getRecentlyDeletedRetention(database.client)).toBe(15);
    const [stored] = await database.client.query<{ updated_at: number }>(
      "SELECT updated_at FROM synced_settings WHERE key = 'recentlyDeletedRetentionDays'",
    );
    expect(stored?.updated_at).toBeGreaterThanOrEqual(2);
  });

  it('shortening saves the days and drops, with markers, only the visible items it removes', async () => {
    const database = await openDatabase();
    await binned(database, entry('pre'), 40 * DAY);
    await binned(database, entry('mid'), 80 * DAY);
    await binned(database, entry('new'), 99 * DAY);

    const { statements, removed } = await planApplyRetention(database.client, 7, now);
    await write(database, statements);

    expect(removed).toBe(1);
    expect(await getRecentlyDeletedRetention(database.client)).toBe(7);
    expect((await listAllBinItems(database.client)).map((i) => i.itemId)).toEqual(['new']);
    expect(await markerRows(database, 'recently_deleted')).toHaveLength(1);
    expect(await listRecentlyDeleted(database.client, now, 7)).toHaveLength(1);
  });

  it('shortening that loses no visible item counts nothing and writes no marker', async () => {
    const database = await openDatabase();
    await binned(database, entry('pre'), 40 * DAY);
    await binned(database, entry('new'), 99 * DAY);

    const { statements, removed } = await planApplyRetention(database.client, 7, now);
    await write(database, statements);

    expect(removed).toBe(0);
    expect((await listAllBinItems(database.client)).map((i) => i.itemId)).toEqual(['new']);
    expect(await markerRows(database, 'recently_deleted')).toEqual([]);
  });

  it('a longer value drops nothing with markers, and purges expired items without them', async () => {
    const database = await openDatabase();
    await write(database, [setRecentlyDeletedRetentionStatement(15, utcMillis(1))]);
    await binned(database, entry('pre'), 80 * DAY);
    await binned(database, entry('new'), 99 * DAY);

    const { statements, removed } = await planApplyRetention(database.client, 30, now);
    await write(database, statements);

    expect(removed).toBe(0);
    expect(await getRecentlyDeletedRetention(database.client)).toBe(30);
    expect((await listAllBinItems(database.client)).map((i) => i.itemId)).toEqual(['new']);
    expect(await markerRows(database, 'recently_deleted')).toEqual([]);
  });
});

describe('Delete forever of a Budget (story 90)', () => {
  it('leaves no Budget, no limit and no limit marker; one marker for the bin item', async () => {
    const database = await openDatabase();
    const budget = testBudget({ id: 'bud' as BudgetId });
    const limit = {
      budgetId: budget.id,
      categoryId: 'c1' as CategoryId,
      limitAmount: 500 as MinorUnits,
      limitShare: null,
    };
    await write(database, [
      budgetStatement(budget),
      {
        sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
          VALUES ('bud', 'c1', 500, NULL, 1)`,
      },
    ]);
    await write(
      database,
      deleteBudgetStatements(
        budget,
        [limit],
        { manualEntryIds: [], excludedEntryIds: [] },
        now,
        'g1',
      ),
    );
    const [item] = await listAllBinItems(database.client);
    if (item === undefined) throw new Error('item missing');

    await write(database, deleteForeverStatements(item, now));

    expect(await listAllBinItems(database.client)).toEqual([]);
    expect(await database.client.query('SELECT id FROM budgets')).toEqual([]);
    expect(await database.client.query('SELECT budget_id FROM budget_category_limits')).toEqual([]);
    expect(await markerRows(database, 'budget_category_limits')).toEqual([]);
    expect(await markerRows(database, 'recently_deleted')).toHaveLength(1);
  });
});

describe('countUsage', () => {
  it('counts the bin items that name an Account, Category or Book', async () => {
    const database = await openDatabase();
    await binned(database, entry('e1', { categoryId: 'c1' as Entry['categoryId'] }));
    await binned(database, entry('e2', { bookId: 'b1' as BookId }));

    const { client } = database;
    const deleted = async (ref: Parameters<typeof countUsage>[1]) =>
      (await countUsage(client, ref)).deletedItems;
    expect(await deleted({ accountId: DEFAULT_ACCOUNT_ID })).toBe(2);
    expect(await deleted({ categoryId: 'c1' })).toBe(1);
    expect(await deleted({ bookId: 'b1' })).toBe(1);
    expect(await deleted({ bookId: 'none' })).toBe(0);
  });

  it('skips a bin row whose id list cannot be read', async () => {
    const database = await openDatabase();
    await binned(database, entry('e1', { bookId: 'b1' as BookId }));
    await write(database, [{ sql: "UPDATE recently_deleted SET book_ids = 'not json'" }]);
    expect(await countUsage(database.client, { bookId: 'b1' })).toEqual({
      entries: 0,
      budgets: 0,
      loans: 0,
      deletedItems: 0,
    });
  });
});
