// @vitest-environment node
import { type CategoryId, type EntryId, planLevelMove, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import type { ReadClient } from '../client/db-client';
import type { Database } from '../startup/start-database';
import { listCategories } from '../repositories/categories-repository';
import { levelMoveStatements } from '../repositories/category-level-move-statements';
import { getEntry } from '../repositories/entries-repository';
import { getBinItem, listAllBinItems } from '../repositories/recently-deleted-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { savedReportRemapStatements } from '../repositories/saved-report-remap';
import { seededFilters, seedReportsWith } from '../testing/saved-report-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { binEntry as entryRow } from '../testing/bin-fixture';
import { binned, openBinDatabase, writeBin } from '../testing/bin-fixture';

let database: Database;
let client: ReadClient;
const open = async () => {
  database = await openBinDatabase();
  ({ client } = database);
  await writeBin(database, categorySeed([food, drinks, coffee]));
};

const cid = (id: string) => id as CategoryId;
const food = testCategory({ id: cid('food'), name: 'Food' });
const drinks = testCategory({ id: cid('drinks'), name: 'Drinks' });
const coffee = testCategory({ id: cid('coffee'), name: 'Coffee', parentId: cid('food') });

async function binEntry(id: string, pair: [string, string | null]) {
  await binned(
    database,
    entryRow(id, {
      categoryId: cid(pair[0]),
      subcategoryId: pair[1] === null ? null : cid(pair[1]),
    }),
  );
}

async function moveAndRestore(categoryId: string, parentId: string | null, entryId: string) {
  const plan = planLevelMove(
    { categoryId: cid(categoryId), parentId: parentId === null ? null : cid(parentId) },
    await listCategories(client),
  );
  if (!plan.ok) throw new Error(`refused: ${plan.error}`);
  const binItems = await listAllBinItems(client);
  await writeBin(database, levelMoveStatements(plan.value, utcMillis(100), binItems));
  const [item] = await listAllBinItems(client);
  const restored = await planRestoreItem(client, item?.id ?? '', utcMillis(200));
  expect(restored.outcome.kind).toBe('restored');
  await writeBin(database, restored.statements);
  return getEntry(client, entryId as EntryId);
}

describe('level move and Recently Deleted payloads', () => {
  it('a Subcategory made a main Category: a deleted Entry restores onto (itself, none)', async () => {
    await open();
    await binEntry('e1', ['food', 'coffee']);

    const entry = await moveAndRestore('coffee', null, 'e1');

    expect(entry).toMatchObject({ categoryId: 'coffee', subcategoryId: null });
  });

  it('a main Category made a Subcategory: a deleted Entry restores onto (new parent, itself)', async () => {
    await open();
    await binEntry('e1', ['drinks', null]);

    const entry = await moveAndRestore('drinks', 'food', 'e1');

    expect(entry).toMatchObject({ categoryId: 'food', subcategoryId: 'drinks' });
  });

  it('rebuilds the bin item Category ids and leaves unrelated items alone', async () => {
    await open();
    await binEntry('e1', ['food', 'coffee']);
    await binEntry('e2', ['food', null]);
    const unrelated = await getBinItem(
      client,
      (await listAllBinItems(client)).find((i) => i.itemId === 'e2')?.id ?? '',
    );

    const plan = planLevelMove(
      { categoryId: cid('coffee'), parentId: null },
      await listCategories(client),
    );
    if (!plan.ok) throw new Error('refused');
    await writeBin(
      database,
      levelMoveStatements(plan.value, utcMillis(100), await listAllBinItems(client)),
    );

    const items = await listAllBinItems(client);
    expect(items.find((i) => i.itemId === 'e1')?.categoryIds).toEqual(['coffee']);
    expect(items.find((i) => i.itemId === 'e2')).toEqual(unrelated);
  });

  it('a Subcategory made a main Category: "Food" becomes "Food" + "Coffee" in every Saved Report place', async () => {
    await open();
    await seedReportsWith((s) => writeBin(database, s), { categoryIds: [cid('food')] });
    const plan = planLevelMove(
      { categoryId: cid('coffee'), parentId: null },
      await listCategories(client),
    );
    if (!plan.ok) throw new Error('refused');
    const reports = await savedReportRemapStatements(
      client,
      { categories: { remaps: [], pairRewrite: plan.value.rewrite } },
      utcMillis(100),
    );
    await writeBin(
      database,
      levelMoveStatements(plan.value, utcMillis(100), await listAllBinItems(client), reports),
    );

    const held = await seededFilters(client);
    for (const filter of [held.live, held.bin, held.last]) {
      expect(filter.categoryIds).toEqual(['food', 'coffee']);
    }
  });
});
