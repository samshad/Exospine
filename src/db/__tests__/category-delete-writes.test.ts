// @vitest-environment node
import {
  type Category,
  type CategoryId,
  buildDeleteBundle,
  type EntryId,
  type LoanId,
  type SavedTitleId,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listCategories } from '../repositories/categories-repository';
import {
  deleteCategoryStatements,
  getCategoryDeleteTarget,
  getCategoryUsage,
} from '../repositories/category-delete-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import {
  deleteBundleStatements,
  getBinItem,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { restoreStatements } from '../repositories/recently-deleted-restore';
import { listSavedTitles } from '../repositories/saved-titles-repository';
import { migrate } from '../schema/migrate';
import {
  categorySeed,
  savedTitleSeed,
  testCategory,
  testSavedTitle,
} from '../testing/catalog-fixtures';
import { markerRows } from '../testing/bin-fixture';
import { testEntry } from '../testing/entry-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const cid = (id: string) => id as CategoryId;
const main = testCategory({ id: cid('food'), name: 'Food' });
const sub = testCategory({ id: cid('snacks'), name: 'Snacks', parentId: cid('food') });
const titleOnMain = testSavedTitle({
  id: 'tm' as SavedTitleId,
  pattern: 'Market',
  categoryId: cid('food'),
});
const titleOnSub = testSavedTitle({
  id: 'ts' as SavedTitleId,
  pattern: 'Kiosk',
  categoryId: cid('food'),
  subcategoryId: cid('snacks'),
});

const open = async (categories: readonly Category[] = [main, sub]) => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...categorySeed(categories),
    ...savedTitleSeed([titleOnMain, titleOnSub]),
  ]);
};
const markersOf = (table: string) => markerRows({ client }, table);

describe('Category delete writes', () => {
  it('moves a Subcategory and its Saved Titles to Recently Deleted with one marker per row', async () => {
    await open();
    const categories = await listCategories(client);
    const titles = await listSavedTitles(client);
    const target = await getCategoryDeleteTarget(client, sub, categories, titles);
    await client.transaction(deleteCategoryStatements(target, utcMillis(9000), 'g1'));

    expect((await listCategories(client)).map((c) => c.id)).toEqual(['food']);
    expect((await listSavedTitles(client)).map((t) => t.id)).toEqual(['tm']);
    const bin = await listAllBinItems(client);
    expect(bin).toHaveLength(1);
    expect(bin[0]).toMatchObject({ itemType: 'category', groupId: 'g1', title: 'Snacks' });
    expect(await markersOf('categories')).toEqual([{ row_id: 'snacks', deleted_at: 9000 }]);
    expect(await markersOf('saved_titles')).toEqual([{ row_id: 'ts', deleted_at: 9000 }]);
  });

  it('deletes a main Category with its Saved Titles in one batch', async () => {
    await open([main]);
    const target = await getCategoryDeleteTarget(
      client,
      main,
      await listCategories(client),
      await listSavedTitles(client),
    );
    await client.transaction(deleteCategoryStatements(target, utcMillis(9000), 'g1'));

    expect(await listCategories(client)).toEqual([]);
    expect(await listSavedTitles(client)).toEqual([]);
    expect((await markersOf('categories')).map((m) => m.row_id)).toEqual(['food']);
    expect((await markersOf('saved_titles')).map((m) => m.row_id)).toEqual(['tm', 'ts']);
  });

  it('changes nothing when the batch fails', async () => {
    await open();
    const target = await getCategoryDeleteTarget(
      client,
      sub,
      await listCategories(client),
      await listSavedTitles(client),
    );
    const statements = [
      ...deleteCategoryStatements(target, utcMillis(9000), 'g1'),
      { sql: 'INSERT INTO no_such_table VALUES (1)', params: [] },
    ];
    await expect(client.transaction(statements)).rejects.toBeDefined();

    expect(await listCategories(client)).toHaveLength(2);
    expect(await listSavedTitles(client)).toHaveLength(2);
    expect(await listAllBinItems(client)).toEqual([]);
    expect(await markersOf('categories')).toEqual([]);
    expect(await markersOf('saved_titles')).toEqual([]);
  });

  it('undo brings the rows back stamped newer than the marker', async () => {
    await open();
    const target = await getCategoryDeleteTarget(
      client,
      sub,
      await listCategories(client),
      await listSavedTitles(client),
    );
    await client.transaction(deleteCategoryStatements(target, utcMillis(9000), 'g1'));
    const item = await getBinItem(client, 'g1:snacks');
    if (item === null) throw new Error('missing bin item');
    await client.transaction(restoreStatements(item, utcMillis(5000)));

    expect((await listCategories(client)).map((c) => c.id).sort()).toEqual(['food', 'snacks']);
    expect((await listSavedTitles(client)).map((t) => t.id).sort()).toEqual(['tm', 'ts']);
    expect(await listAllBinItems(client)).toEqual([]);
    const stamps = await client.query<{ updated_at: number }>(
      "SELECT updated_at FROM categories WHERE id = 'snacks'",
    );
    expect(stamps[0]?.updated_at).toBeGreaterThan(9000);
  });

  it('undo is skipped once the bin item is gone', async () => {
    await open();
    const target = await getCategoryDeleteTarget(
      client,
      sub,
      await listCategories(client),
      await listSavedTitles(client),
    );
    await client.transaction(deleteCategoryStatements(target, utcMillis(9000), 'g1'));
    const item = await getBinItem(client, 'g1:snacks');
    if (item === null) throw new Error('missing bin item');
    await client.transaction([{ sql: 'DELETE FROM recently_deleted', params: [] }]);
    await client.transaction(restoreStatements(item, utcMillis(5000)));

    expect((await listCategories(client)).map((c) => c.id)).toEqual(['food']);
  });

  it('restore never brings a Subcategory back when its main Category is not live', async () => {
    await open();
    const target = await getCategoryDeleteTarget(
      client,
      sub,
      await listCategories(client),
      await listSavedTitles(client),
    );
    await client.transaction(deleteCategoryStatements(target, utcMillis(9000), 'g1'));
    const item = await getBinItem(client, 'g1:snacks');
    if (item === null) throw new Error('missing bin item');
    await client.transaction([{ sql: "DELETE FROM categories WHERE id = 'food'", params: [] }]);
    await client.transaction(restoreStatements(item, utcMillis(5000)));

    expect(await listCategories(client)).toEqual([]);
  });

  it('counts Entries that name a Subcategory only as their Subcategory, never its own deleted copy', async () => {
    await open();
    await client.transaction([
      createEntryStatement(
        testEntry({ id: 'e1' as EntryId, categoryId: cid('food'), subcategoryId: cid('snacks') }),
      ),
      createEntryStatement(
        testEntry({ id: 'e2' as EntryId, categoryId: cid('food'), subcategoryId: null }),
      ),
    ]);

    expect(await getCategoryUsage(client, cid('snacks'))).toEqual({
      entries: 1,
      budgets: 0,
      loans: 0,
      deletedItems: 0,
    });
    expect(await getCategoryUsage(client, cid('food'))).toEqual({
      entries: 2,
      budgets: 0,
      loans: 0,
      deletedItems: 0,
    });

    await client.transaction([{ sql: "DELETE FROM entries WHERE id = 'e1'", params: [] }]);
    const target = await getCategoryDeleteTarget(
      client,
      sub,
      await listCategories(client),
      await listSavedTitles(client),
    );
    await client.transaction(deleteCategoryStatements(target, utcMillis(9000), 'g1'));
    expect((await listAllBinItems(client)).map((item) => item.id)).toEqual(['g1:snacks']);
    expect((await getCategoryUsage(client, cid('snacks'))).deletedItems).toBe(0);
  });

  it('counts a deleted Entry that names the Subcategory', async () => {
    await open();
    const entry = testEntry({
      id: 'e1' as EntryId,
      categoryId: cid('food'),
      subcategoryId: cid('snacks'),
    });
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry, categoryName: 'Food' }],
      utcMillis(9000),
      'g1',
    );
    await client.transaction(deleteBundleStatements(bundle));
    expect((await getCategoryUsage(client, cid('snacks'))).deletedItems).toBe(1);
  });
});

describe('a Category that only a Loan holds as its interest Category', () => {
  const loan = testLoan({ id: 'l1' as LoanId, interestCategoryId: cid('food') });
  const unused = { entries: 0, budgets: 0, loans: 0, deletedItems: 0 };

  it('is in use, once, also when it is archived', async () => {
    await open([{ ...main, isArchived: true }]);
    await client.transaction([loanStatement(loan)]);
    expect(await getCategoryUsage(client, cid('food'))).toEqual({ ...unused, loans: 1 });
  });

  it('is in use by a deleted Loan', async () => {
    await open([main]);
    await client.transaction([loanStatement(loan)]);
    await client.transaction(
      deleteBundleStatements(
        buildDeleteBundle([{ type: 'loan', loan, entries: [] }], utcMillis(9000), 'g1'),
      ),
    );
    expect(await getCategoryUsage(client, cid('food'))).toEqual({ ...unused, deletedItems: 1 });
  });
});
