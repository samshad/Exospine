// @vitest-environment node
import {
  type Account,
  type AccountId,
  type BookId,
  type EntryId,
  HOME_BOOK_ID,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { createAccountStatements, listAccounts } from '../repositories/accounts-repository';
import {
  deleteBookStatements,
  getBookUsage,
  undoDeleteBookStatements,
} from '../repositories/book-delete-repository';
import { listBooks } from '../repositories/books-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { getBinItem, listAllBinItems } from '../repositories/recently-deleted-repository';
import { migrate } from '../schema/migrate';
import { testAccount } from '../testing/account-fixture';
import { bookSeed, testBook } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const book = testBook({ id: 'studio' as BookId });
const account = (id: string, defaultBookId: BookId | null): Account =>
  testAccount({ id: id as AccountId, name: id, defaultBookId, sortOrder: 0 });

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...bookSeed([book]),
    ...createAccountStatements(account('a', book.id), null, utcMillis(1)),
    ...createAccountStatements(account('b', book.id), null, utcMillis(1)),
    ...createAccountStatements(account('c', HOME_BOOK_ID), null, utcMillis(1)),
  ]);
};
const defaults = async () =>
  Object.fromEntries((await listAccounts(client)).map((a) => [a.id, a.defaultBookId]));

describe('Book delete writes', () => {
  it('moves the Book to Recently Deleted with a marker and clears the Accounts that default to it', async () => {
    await open();
    await client.transaction(deleteBookStatements(book, utcMillis(9000), 'g1'));

    expect((await listBooks(client)).map((b) => b.id)).toEqual([HOME_BOOK_ID]);
    expect(await listAllBinItems(client)).toHaveLength(1);
    expect(
      await client.query(
        "SELECT row_id, deleted_at FROM delete_markers WHERE table_name = 'books'",
      ),
    ).toEqual([{ row_id: 'studio', deleted_at: 9000 }]);
    expect(await defaults()).toMatchObject({ a: null, b: null, c: HOME_BOOK_ID });
  });

  it('changes nothing when the batch fails', async () => {
    await open();
    await expect(
      client.transaction([
        ...deleteBookStatements(book, utcMillis(9000), 'g1'),
        { sql: 'INSERT INTO no_such_table VALUES (1)', params: [] },
      ]),
    ).rejects.toBeDefined();

    expect(await listBooks(client)).toHaveLength(2);
    expect(await defaults()).toMatchObject({ a: book.id, b: book.id });
    expect(await listAllBinItems(client)).toEqual([]);
  });

  it('undo gives the Book back, and the default only to Accounts that still have none', async () => {
    await open();
    await client.transaction(deleteBookStatements(book, utcMillis(9000), 'g1'));
    await client.transaction([
      { sql: "UPDATE accounts SET default_book_id = 'home' WHERE id = 'b'", params: [] },
    ]);
    const item = await getBinItem(client, 'g1:studio');
    if (item === null) throw new Error('missing bin item');
    await client.transaction(
      undoDeleteBookStatements(item, ['a', 'b'] as AccountId[], utcMillis(5000)),
    );

    expect((await listBooks(client)).map((b) => b.id).sort()).toEqual(['home', 'studio']);
    expect(await defaults()).toMatchObject({ a: book.id, b: HOME_BOOK_ID });
    expect(await listAllBinItems(client)).toEqual([]);
    expect(
      await client.query<{ updated_at: number }>(
        "SELECT updated_at FROM books WHERE id = 'studio'",
      ),
    ).toEqual([{ updated_at: 9001 }]);
  });

  it('undo gives no default back to a Book that is not there', async () => {
    await open();
    await client.transaction(deleteBookStatements(book, utcMillis(9000), 'g1'));
    const item = await getBinItem(client, 'g1:studio');
    if (item === null) throw new Error('missing bin item');
    await client.transaction([{ sql: 'DELETE FROM recently_deleted', params: [] }]);
    await client.transaction(
      undoDeleteBookStatements(item, ['a', 'b'] as AccountId[], utcMillis(5000)),
    );

    expect((await listBooks(client)).map((b) => b.id)).toEqual([HOME_BOOK_ID]);
    expect(await defaults()).toMatchObject({ a: null, b: null });
  });

  it('counts live Entries and Recently Deleted items', async () => {
    await open();
    await client.transaction([
      createEntryStatement(testEntry({ id: 'e1' as EntryId, bookId: book.id })),
    ]);
    expect(await getBookUsage(client, book.id)).toEqual({
      entries: 1,
      budgets: 0,
      loans: 0,
      taxFilings: 0,
      deletedItems: 0,
    });
  });
});
