// @vitest-environment node
import { levelMoveStatements } from '../repositories/category-level-move-statements';
import {
  type Category,
  type CategoryId,
  type CurrencyCode,
  type EntryId,
  type LevelMovePlan,
  planCategoryArchive,
  planCategoryUnarchive,
  planLevelMove,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  archiveCategoryStatements,
  createCategoryStatement,
  listCategories,
  listCategoryEntryFacts,
  reorderCategoriesStatements,
  unarchiveCategoriesStatement,
  updateCategoryStatements,
} from '../repositories/categories-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { listSavedTitles } from '../repositories/saved-titles-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { saveKeys } from '../save/save-keys';
import { migrate } from '../schema/migrate';
import {
  categorySeed,
  savedTitleSeed,
  testCategory,
  testSavedTitle,
} from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { savedReportRemapStatements } from '../repositories/saved-report-remap';
import { seededFilters, seedReportsWith } from '../testing/saved-report-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const open = async (seed: readonly Category[] = []) => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction(categorySeed(seed));
};
const now = (n: number) => utcMillis(n);
const cid = (id: string) => id as CategoryId;
const cat = (id: string, over: Partial<Category> = {}) =>
  testCategory({ id: cid(id), name: id, ...over });
const stamps = async () =>
  Object.fromEntries(
    (
      await client.query<{ id: string; updated_at: number }>(
        'SELECT id, updated_at FROM categories',
      )
    ).map((row) => [row.id, row.updated_at]),
  );
const pick = (all: readonly Category[], id: string): Category => {
  const found = all.find((c) => c.id === id);
  if (!found) throw new Error('missing ' + id);
  return found;
};
const byId = async (id: string) => (await listCategories(client)).find((c) => c.id === id);

describe('create', () => {
  it('lands at the end of its group: a main by Kind, a Subcategory by parent', async () => {
    await open([
      cat('food'),
      cat('pay', { kind: 'income' }),
      cat('rent'),
      cat('coffee', { parentId: cid('food') }),
    ]);
    await client.transaction([
      createCategoryStatement(cat('gym'), now(5)),
      createCategoryStatement(cat('bonus', { kind: 'income' }), now(5)),
      createCategoryStatement(cat('tea', { parentId: cid('food') }), now(5)),
      createCategoryStatement(cat('other-sub', { parentId: cid('rent') }), now(5)),
    ]);

    const order = async (id: string) => (await byId(id))?.sortOrder;
    expect([await order('gym'), await order('bonus')]).toEqual([2, 1]);
    expect([await order('tea'), await order('other-sub')]).toEqual([1, 0]);
  });
});

describe('save an edit', () => {
  it('carries the Subcategories to the new Kind and leaves Entries alone', async () => {
    await open([cat('food'), cat('coffee', { parentId: cid('food') })]);
    await client.transaction([createEntryStatement(testEntry({ categoryId: cid('food') }))]);

    await client.transaction(
      updateCategoryStatements(
        cat('food', { name: 'Eats', kind: 'income', icon: 'x', colour: 3 }),
        now(9),
      ),
    );

    expect(await byId('food')).toMatchObject({
      name: 'Eats',
      kind: 'income',
      icon: 'x',
      colour: 3,
    });
    expect((await byId('coffee'))?.kind).toBe('income');
    expect((await getEntry(client, testEntry().id))?.categoryId).toBe('food');
  });

  it('edits a Subcategory without touching its siblings', async () => {
    await open([
      cat('food'),
      cat('coffee', { parentId: cid('food') }),
      cat('tea', { parentId: cid('food') }),
    ]);
    await client.transaction(
      updateCategoryStatements(cat('coffee', { name: 'Espresso', parentId: cid('food') }), now(9)),
    );
    expect((await byId('coffee'))?.name).toBe('Espresso');
    expect((await byId('tea'))?.name).toBe('tea');
  });
});

describe('reorder', () => {
  it('writes only rows that moved, per group, with a newer stamp', async () => {
    await open([cat('a'), cat('b'), cat('c'), cat('inc', { kind: 'income' })]);
    const current = await listCategories(client);
    const statements = reorderCategoriesStatements(
      current,
      [[cid('c'), cid('a'), cid('b')], [cid('inc')]],
      now(0),
    );
    expect(statements).toHaveLength(3);
    await client.transaction(statements);

    const rows = await listCategories(client);
    expect(rows.map((c) => [c.id, c.sortOrder])).toEqual([
      ['c', 0],
      ['inc', 0],
      ['a', 1],
      ['b', 2],
    ]);
    expect((await stamps()).a).toBeGreaterThan(0);
  });

  it('leaves unmoved rows and their stamps alone even without a current list', async () => {
    await open([
      cat('food'),
      cat('coffee', { parentId: cid('food') }),
      cat('tea', { parentId: cid('food') }),
    ]);
    await client.transaction(
      reorderCategoriesStatements([], [[cid('coffee'), cid('tea')]], now(9)),
    );
    expect(await stamps()).toMatchObject({ coffee: 0, tea: 0 });

    await client.transaction(
      reorderCategoriesStatements([], [[cid('tea'), cid('coffee')]], now(9)),
    );
    expect(await stamps()).toMatchObject({ coffee: 9, tea: 9 });
  });
});

describe('archive', () => {
  it('Undo unarchives the Category and only the Subcategories the archive took', async () => {
    await open([
      cat('food'),
      cat('coffee', { parentId: cid('food') }),
      cat('tea', { parentId: cid('food') }),
      cat('old', { parentId: cid('food'), isArchived: true }),
    ]);
    const all = await listCategories(client);
    const plan = planCategoryArchive(pick(all, 'food'), all);
    await client.transaction(archiveCategoryStatements(plan, now(7)));
    expect((await listCategories(client)).every((c) => c.isArchived)).toBe(true);

    await client.transaction([
      unarchiveCategoriesStatement([plan.categoryId, ...plan.subcategoryIds], now(8)),
    ]);
    const after = await listCategories(client);
    expect(after.filter((c) => c.isArchived).map((c) => c.id)).toEqual(['old']);
  });

  it('unarchive restores a main with all its archived Subcategories', async () => {
    await open([
      cat('food', { isArchived: true }),
      cat('coffee', { parentId: cid('food'), isArchived: true }),
    ]);
    const all = await listCategories(client);
    const ids = planCategoryUnarchive(pick(all, 'food'), all);
    await client.transaction([unarchiveCategoriesStatement(ids, now(3))]);
    expect((await listCategories(client)).some((c) => c.isArchived)).toBe(false);
  });
});

describe('level move', () => {
  const plan = async (categoryId: string, parentId: string | null): Promise<LevelMovePlan> => {
    const result = planLevelMove(
      { categoryId: cid(categoryId), parentId: parentId === null ? null : cid(parentId) },
      await listCategories(client),
    );
    if (!result.ok) throw new Error(`refused: ${result.error}`);
    return result.value;
  };
  const seedUsers = async () => {
    await client.transaction([
      {
        sql: `INSERT INTO accounts (id, name, account_type, currency, sort_order, is_default, is_closed, created_at, updated_at)
        VALUES ('closed', 'Old', 'cash', 'CAD', 5, 0, 1, 0, 0)`,
        params: [],
      },
      createEntryStatement(
        testEntry({ id: 'e1' as EntryId, categoryId: cid('food'), subcategoryId: cid('coffee') }),
      ),
      createEntryStatement(
        testEntry({
          id: 'e2' as EntryId,
          accountId: 'closed' as never,
          categoryId: cid('food'),
          subcategoryId: cid('coffee'),
          currency: 'CAD' as CurrencyCode,
        }),
      ),
      createEntryStatement(testEntry({ id: 'e3' as EntryId, categoryId: cid('food') })),
      ...savedTitleSeed([
        testSavedTitle({
          id: 't1' as never,
          pattern: 'Bean',
          categoryId: cid('food'),
          subcategoryId: cid('coffee'),
        }),
        testSavedTitle({ id: 't2' as never, pattern: 'Misc', categoryId: cid('food') }),
      ]),
    ]);
  };
  const open2 = () =>
    open([
      cat('food'),
      cat('drinks'),
      cat('coffee', { parentId: cid('food') }),
      cat('tea', { parentId: cid('drinks') }),
    ]);

  it('rewrites every Entry (a Closed Account too) and Saved Title, each newer', async () => {
    await open2();
    await seedUsers();
    const move = await plan('coffee', 'drinks');

    await client.transaction(levelMoveStatements(move, now(0), []));

    expect(await byId('coffee')).toMatchObject({ parentId: 'drinks', sortOrder: 1 });
    for (const id of ['e1', 'e2']) {
      expect(await getEntry(client, id as EntryId)).toMatchObject({
        categoryId: 'drinks',
        subcategoryId: 'coffee',
      });
    }
    expect((await getEntry(client, 'e3' as EntryId))?.categoryId).toBe('food');
    const titles = await listSavedTitles(client);
    expect(titles.map((t) => [t.pattern, t.categoryId, t.subcategoryId])).toEqual([
      ['Bean', 'drinks', 'coffee'],
      ['Misc', 'food', null],
    ]);
    const updated = await client.query<{ id: string; updated_at: number }>(
      "SELECT id, updated_at FROM entries WHERE id IN ('e1', 'e2') UNION ALL SELECT id, updated_at FROM saved_titles WHERE id = 't1'",
    );
    expect(updated.every((row) => row.updated_at > 1000)).toBe(true);
  });

  it('moves Saved Report filters with a Subcategory moved under another main, in the same write', async () => {
    await open2();
    await seedUsers();
    await seedReportsWith((s) => client.transaction(s), {
      categoryIds: [cid('food')],
      subcategoryIds: [cid('coffee')],
    });
    const move = await plan('coffee', 'drinks');
    const reports = await savedReportRemapStatements(
      client,
      { categories: { remaps: [], pairRewrite: move.rewrite } },
      now(0),
    );

    await client.transaction(
      levelMoveStatements(move, now(0), await listAllBinItems(client), reports),
    );

    const held = await seededFilters(client);
    for (const filter of [held.live, held.bin, held.last]) {
      expect(filter.categoryIds).toEqual(['drinks']);
      expect(filter.subcategoryIds).toEqual(['coffee']);
    }
  });

  it('making a Subcategory a main moves its Entries to (self, none)', async () => {
    await open2();
    await seedUsers();
    await client.transaction(levelMoveStatements(await plan('coffee', null), now(0), []));
    expect(await getEntry(client, 'e1' as EntryId)).toMatchObject({
      categoryId: 'coffee',
      subcategoryId: null,
    });
    expect(await byId('coffee')).toMatchObject({ parentId: null, sortOrder: 2 });
  });

  it('a forced failure leaves every row unchanged', async () => {
    await open2();
    await seedUsers();
    const before = {
      categories: await listCategories(client),
      titles: await listSavedTitles(client),
      entry: await getEntry(client, 'e2' as EntryId),
    };

    await expect(
      client.transaction([
        ...levelMoveStatements(await plan('coffee', 'drinks'), now(0), []),
        { sql: 'INSERT INTO no_such_table VALUES (1)', params: [] },
      ]),
    ).rejects.toBeDefined();

    expect(await listCategories(client)).toEqual(before.categories);
    expect(await listSavedTitles(client)).toEqual(before.titles);
    expect(await getEntry(client, 'e2' as EntryId)).toEqual(before.entry);
  });
});

describe('Entry facts and save keys', () => {
  it('lists the Entries naming a Category as a main or a Subcategory', async () => {
    await open([cat('food'), cat('coffee', { parentId: cid('food') })]);
    await client.transaction([
      createEntryStatement(
        testEntry({ id: 'a' as EntryId, categoryId: cid('food'), amount: 500 as MinorUnits }),
      ),
      createEntryStatement(
        testEntry({ id: 'b' as EntryId, categoryId: cid('food'), subcategoryId: cid('coffee') }),
      ),
      createEntryStatement(testEntry({ id: 'c' as EntryId, categoryId: cid('other') })),
    ]);

    expect(await listCategoryEntryFacts(client, cid('food'))).toHaveLength(2);
    // The whole row, so the filed-return guard can read it.
    expect(await listCategoryEntryFacts(client, cid('coffee'))).toEqual([
      testEntry({ id: 'b' as EntryId, categoryId: cid('food'), subcategoryId: cid('coffee') }),
    ]);
  });

  it('names the Category keys', () => {
    expect(saveKeys.category(cid('c1'))).toBe('category:c1');
    expect(saveKeys.categoryAction('x')).toBe('category-action:x');
    expect(saveKeys.categoryOrder).toBe('categories:order');
  });
});
