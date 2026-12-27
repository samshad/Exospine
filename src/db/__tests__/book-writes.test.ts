// @vitest-environment node
import {
  type Account,
  type AccountId,
  type BookId,
  type CurrencyCode,
  HOME_BOOK_ID,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { createAccountStatements, listAccounts } from '../repositories/accounts-repository';
import {
  archiveBookStatements,
  createBookStatement,
  listBooks,
  unarchiveBookStatement,
  undoArchiveBookStatements,
  updateBookStatement,
} from '../repositories/books-repository';
import { migrate } from '../schema/migrate';
import { bookSeed, testBook } from '../testing/catalog-fixtures';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
};
const now = (n: number) => utcMillis(n);
const bid = (id: string) => id as BookId;
const aid = (id: string) => id as AccountId;
const account = (id: string, defaultBookId: BookId | null): Account => ({
  id: aid(id),
  name: id,
  type: 'checking',
  last4: null,
  currency: 'CAD' as CurrencyCode,
  defaultBookId,
  colour: null,
  sortOrder: 0,
  isDefault: false,
  isClosed: false,
});
const seedAccounts = (accounts: Account[]) =>
  client.transaction(accounts.flatMap((a) => createAccountStatements(a, null, now(1))));
const defaults = async () =>
  (await listAccounts(client)).map((a) => [a.id, a.defaultBookId] as const);
const stamp = async (table: string, id: string) =>
  (
    await client.query<{ updated_at: number }>(`SELECT updated_at FROM ${table} WHERE id = ?`, [id])
  )[0]?.updated_at;

describe('Book writes', () => {
  it('creates a Business Book', async () => {
    await open();
    await client.transaction([createBookStatement(testBook({ colour: 0xff112233 }), now(5))]);

    expect(await listBooks(client)).toContainEqual(testBook({ colour: 0xff112233 }));
    expect(await stamp('books', 'book-1')).toBe(5);
  });

  it('renames and recolours a Book, stamping it newer even with a slow clock', async () => {
    await open();
    await client.transaction(bookSeed([testBook()]));
    await client.transaction([
      updateBookStatement(testBook({ name: 'Studio 2', colour: 0xff000000 }), now(1)),
    ]);

    const book = (await listBooks(client)).find((b) => b.id === bid('book-1'));
    expect(book).toMatchObject({ name: 'Studio 2', colour: 0xff000000, kind: 'business' });
    expect(await stamp('books', 'book-1')).toBe(1001);
  });

  it('never renames, recolours or archives Home', async () => {
    await open();
    await client.transaction([
      updateBookStatement(
        { ...testBook(), id: HOME_BOOK_ID, name: 'Mine', colour: 0xff000000 },
        now(5),
      ),
      ...archiveBookStatements(HOME_BOOK_ID, now(6)),
    ]);

    const home = (await listBooks(client)).find((b) => b.id === HOME_BOOK_ID);
    expect(home).toMatchObject({ name: 'Home', colour: null, isArchived: false });
    expect(await stamp('books', 'home')).toBe(0);
  });

  it('archives a Book and clears it as default for every Account that had it', async () => {
    await open();
    await client.transaction(bookSeed([testBook(), testBook({ id: bid('book-2'), name: 'Shop' })]));
    await seedAccounts([
      account('a', bid('book-1')),
      account('b', bid('book-2')),
      account('c', null),
    ]);

    await client.transaction(archiveBookStatements(bid('book-1'), now(9)));

    expect((await listBooks(client)).find((b) => b.id === bid('book-1'))?.isArchived).toBe(true);
    expect(await defaults()).toEqual([
      ['a', null],
      ['b', 'book-2'],
      ['c', null],
    ]);
    expect(await stamp('accounts', 'a')).toBe(9);
    expect(await stamp('accounts', 'b')).toBe(1);
  });

  it('Undo brings back the Book and each default, but keeps a choice made meanwhile', async () => {
    await open();
    await client.transaction(bookSeed([testBook(), testBook({ id: bid('book-2'), name: 'Shop' })]));
    await seedAccounts([account('a', bid('book-1')), account('b', bid('book-1'))]);
    await client.transaction(archiveBookStatements(bid('book-1'), now(9)));
    await client.transaction([
      { sql: 'UPDATE accounts SET default_book_id = ? WHERE id = ?', params: ['book-2', 'b'] },
    ]);

    await client.transaction(
      undoArchiveBookStatements(bid('book-1'), [aid('a'), aid('b')], now(10)),
    );

    expect((await listBooks(client)).find((b) => b.id === bid('book-1'))?.isArchived).toBe(false);
    expect(await defaults()).toEqual([
      ['a', 'book-1'],
      ['b', 'book-2'],
    ]);
  });

  it('Undo with no cleared Accounts only unarchives', async () => {
    await open();
    await client.transaction(bookSeed([testBook({ isArchived: false })]));
    await client.transaction(archiveBookStatements(bid('book-1'), now(2)));
    await client.transaction(undoArchiveBookStatements(bid('book-1'), [], now(3)));

    expect((await listBooks(client)).find((b) => b.id === bid('book-1'))?.isArchived).toBe(false);
  });

  it('unarchives a Book without touching any Account default', async () => {
    await open();
    await client.transaction(bookSeed([testBook()]));
    await seedAccounts([account('a', bid('book-1'))]);
    await client.transaction(archiveBookStatements(bid('book-1'), now(2)));
    await client.transaction([unarchiveBookStatement(bid('book-1'), now(3))]);

    expect((await listBooks(client)).find((b) => b.id === bid('book-1'))?.isArchived).toBe(false);
    expect(await defaults()).toEqual([['a', null]]);
  });

  it('leaves every row unchanged when a later statement in the batch fails', async () => {
    await open();
    await client.transaction(bookSeed([testBook()]));
    await seedAccounts([account('a', bid('book-1'))]);

    await expect(
      client.transaction([
        ...archiveBookStatements(bid('book-1'), now(9)),
        { sql: 'UPDATE no_such_table SET x = 1', params: [] },
      ]),
    ).rejects.toBeDefined();

    expect((await listBooks(client)).find((b) => b.id === bid('book-1'))?.isArchived).toBe(false);
    expect(await defaults()).toEqual([['a', 'book-1']]);
  });
});
