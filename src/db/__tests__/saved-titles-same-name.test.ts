// @vitest-environment node
import { type CategoryId, type SavedTitle, type SavedTitleId, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listCategories } from '../repositories/categories-repository';
import {
  deleteCategoryStatements,
  getCategoryDeleteTarget,
} from '../repositories/category-delete-repository';
import { getBinItem, listAllBinItems } from '../repositories/recently-deleted-repository';
import { restoreStatements } from '../repositories/recently-deleted-restore';
import {
  createSavedTitleStatement,
  listSavedTitles,
  updateSavedTitleStatement,
} from '../repositories/saved-titles-repository';
import { migrate } from '../schema/migrate';
import {
  categorySeed,
  savedTitleSeed,
  testCategory,
  testSavedTitle,
} from '../testing/catalog-fixtures';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const cid = (id: string) => id as CategoryId;
const title = (id: string, pattern: string, over: Partial<SavedTitle> = {}) =>
  testSavedTitle({ id: id as SavedTitleId, pattern, categoryId: cid('food'), ...over });
const food = testCategory({ id: cid('food'), name: 'Food' });
const snacks = testCategory({ id: cid('snacks'), name: 'Snacks', parentId: cid('food') });

const open = async (titles: readonly SavedTitle[]) => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([...categorySeed([food, snacks]), ...savedTitleSeed(titles)]);
};
const held = async () => (await listSavedTitles(client)).map((t) => [t.id, t.pattern]);

/** [the title already stored, the title written after it]: one name by the domain rule. */
const SAME: readonly [string, string][] = [
  ['café', 'CAFÉ'],
  ['\tCafe\u00a0', 'cafe'],
  ['cafe', '\u00a0CAFE\t'],
];

describe('one Saved Title per name (plan 5.2 D1)', () => {
  it.each(SAME)('stored %j: creating %j adds no second row', async (stored, written) => {
    await open([title('a', stored)]);
    await client.transaction([createSavedTitleStatement(title('b', written), utcMillis(2000))]);
    expect(await held()).toEqual([['a', stored]]);
  });

  it.each(SAME)('stored %j: renaming another title to %j changes nothing', async (stored, next) => {
    await open([title('a', stored), title('b', 'Kiosk')]);
    await client.transaction([updateSavedTitleStatement(title('b', next), utcMillis(2000))]);
    expect(await held()).toEqual([
      ['a', stored],
      ['b', 'Kiosk'],
    ]);
  });
});

/** Deletes "Snacks" with its title, adds another title on "Food", then restores "Snacks". */
async function deleteAddRestore(binned: string, added: string) {
  await open([title('old', binned, { subcategoryId: cid('snacks') })]);
  const target = await getCategoryDeleteTarget(
    client,
    snacks,
    await listCategories(client),
    await listSavedTitles(client),
  );
  await client.transaction(deleteCategoryStatements(target, utcMillis(9000), 'g1'));
  expect(await held()).toEqual([]);
  await client.transaction([createSavedTitleStatement(title('new', added), utcMillis(9500))]);
  const item = await getBinItem(client, 'g1:snacks');
  if (item === null) throw new Error('missing bin item');
  await client.transaction(restoreStatements(item, utcMillis(9900)));

  expect((await listCategories(client)).map((c) => c.id).sort()).toEqual(['food', 'snacks']);
  expect(await listAllBinItems(client)).toEqual([]);
}

describe('restoring a Category with a Saved Title', () => {
  it.each(SAME)('leaves out %j once %j was added (plan 5.2 D2)', async (binned, added) => {
    await deleteAddRestore(binned, added);
    expect(await held()).toEqual([['new', added]]);
  });

  it('brings back a title with another name (plan 5.2 D3)', async () => {
    await deleteAddRestore('CAFÉ', 'Kiosk');
    expect((await held()).sort()).toEqual([
      ['new', 'Kiosk'],
      ['old', 'CAFÉ'],
    ]);
  });
});
