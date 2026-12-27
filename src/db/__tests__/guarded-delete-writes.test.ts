// @vitest-environment node
import {
  type Account,
  type AccountId,
  type BookId,
  buildDeleteBundle,
  type CategoryId,
  type EntryId,
  type SavedTitleId,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { deleteAccountStatements } from '../repositories/account-delete-repository';
import { listAccounts } from '../repositories/accounts-repository';
import { deleteBookStatements } from '../repositories/book-delete-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import {
  deleteCategoryStatements,
  getCategoryDeleteTarget,
} from '../repositories/category-delete-repository';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { listSavedTitles } from '../repositories/saved-titles-repository';
import { migrate } from '../schema/migrate';
import { accountStatement, testAccount } from '../testing/account-fixture';
import {
  bookSeed,
  categorySeed,
  savedTitleSeed,
  testBook,
  testCategory,
  testSavedTitle,
} from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const NOW = utcMillis(9000);
const food = testCategory({ id: 'food' as CategoryId, name: 'Food' });
const studio = testBook({ id: 'studio' as BookId });
const visa: Account = testAccount({
  id: 'visa' as AccountId,
  name: 'Visa',
  defaultBookId: studio.id,
});

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...categorySeed([food]),
    ...bookSeed([studio]),
    accountStatement(visa),
    setDevicePreferenceStatement('primaryAccountId', visa.id),
  ]);
};

/** Everything a delete can change, so "nothing changed" is one comparison. */
const snapshot = async () => ({
  categories: (await listCategories(client)).map((c) => c.id),
  books: (await listBooks(client)).map((b) => b.id),
  accounts: (await listAccounts(client)).map((a) => [a.id, a.defaultBookId]),
  titles: (await listSavedTitles(client)).map((t) => t.id),
  bin: (await listAllBinItems(client)).map((item) => item.id),
  markers: await client.query('SELECT id FROM delete_markers ORDER BY id'),
  primary: await getDevicePreference(client, 'primaryAccountId'),
});

const markersFor = (rowId: string) =>
  client.query<{ deleted_at: number }>('SELECT deleted_at FROM delete_markers WHERE row_id = ?', [
    rowId,
  ]);

/** Each delete, planned from the same read with its own group, as two tabs would. */
type Kind = 'Category' | 'Book' | 'Account';
const plans: Record<Kind, { rowId: string; write: (groupId: string) => Promise<Statement[]> }> = {
  Category: {
    rowId: food.id,
    write: async (groupId) =>
      deleteCategoryStatements(
        await getCategoryDeleteTarget(
          client,
          food,
          await listCategories(client),
          await listSavedTitles(client),
        ),
        NOW,
        groupId,
      ),
  },
  Book: {
    rowId: studio.id,
    write: (groupId) => Promise.resolve(deleteBookStatements(studio, NOW, groupId)),
  },
  Account: {
    rowId: visa.id,
    write: (groupId) => Promise.resolve(deleteAccountStatements(visa, visa.id, NOW, groupId)),
  },
};

const usingEntry = {
  Category: testEntry({ id: 'e1' as EntryId, categoryId: food.id }),
  Book: testEntry({ id: 'e1' as EntryId, bookId: studio.id }),
  Account: testEntry({ id: 'e1' as EntryId, accountId: visa.id }),
};

describe.each(['Category', 'Book', 'Account'] as const)('%s delete guard', (kind) => {
  const { rowId, write } = plans[kind];

  it('writes nothing on a second delete of the same row', async () => {
    await open();
    const firstTab = await write('g1');
    const secondTab = await write('g2');
    await client.transaction(firstTab);
    const afterFirst = await snapshot();

    await client.transaction(secondTab);

    expect(await snapshot()).toEqual(afterFirst);
    expect(afterFirst.bin).toEqual([`g1:${rowId}`]);
    expect(await markersFor(rowId)).toHaveLength(1);
  });

  it('writes nothing when an Entry starts using the row between the read and the write', async () => {
    await open();
    const statements = await write('g1');
    await client.transaction([createEntryStatement(usingEntry[kind])]);
    const before = await snapshot();

    await client.transaction(statements);

    expect(await snapshot()).toEqual(before);
  });

  it('writes nothing when a Recently Deleted Entry starts naming the row after the read', async () => {
    await open();
    const statements = await write('g1');
    const entry = usingEntry[kind];
    await client.transaction([
      createEntryStatement(entry),
      ...deleteBundleStatements(
        buildDeleteBundle([{ type: 'entry', entry, categoryName: null }], NOW, 'g0'),
      ),
    ]);
    const before = await snapshot();

    await client.transaction(statements);

    expect(await snapshot()).toEqual(before);
  });

  it('stamps the marker and bin item in SQL past the live row, even after a late edit', async () => {
    await open();
    const statements = await write('g1');
    const table = { Category: 'categories', Book: 'books', Account: 'accounts' }[kind];
    await client.transaction([
      { sql: `UPDATE ${table} SET updated_at = 20000 WHERE id = ?`, params: [rowId] },
    ]);

    await client.transaction(statements);

    expect(await markersFor(rowId)).toEqual([{ deleted_at: 20001 }]);
    expect((await listAllBinItems(client))[0]?.deletedAt).toBe(20001);
  });
});

describe('Category delete guard and Saved Titles', () => {
  it('writes nothing when a Saved Title starts naming the Category after the read', async () => {
    await open();
    const statements = await plans.Category.write('g1');
    await client.transaction(
      savedTitleSeed([testSavedTitle({ id: 't1' as SavedTitleId, categoryId: food.id })]),
    );
    const before = await snapshot();

    await client.transaction(statements);

    expect(await snapshot()).toEqual(before);
  });
});
