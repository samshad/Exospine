// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listAccounts } from '../repositories/accounts-repository';
import { listBooks } from '../repositories/books-repository';
import { migrate } from '../schema/migrate';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;

afterEach(async () => {
  await client.close();
});

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
};

describe('ids read from storage', () => {
  it('skips a Book whose id is not a valid id', async () => {
    await open();
    await client.transaction([
      {
        sql: `INSERT INTO books (id, name, kind, created_at, updated_at)
          VALUES (' padded', 'Bad', 'business', 0, 0)`,
      },
    ]);

    expect((await listBooks(client)).map((book) => book.id)).toEqual(['home']);
  });

  it('skips an Account whose id is not a valid id', async () => {
    await open();
    await client.transaction([
      {
        sql: `INSERT INTO accounts (id, name, account_type, currency, created_at, updated_at)
          VALUES ('good', 'Good', 'cash', 'CAD', 0, 0), ('', 'Bad', 'cash', 'CAD', 0, 0)`,
      },
    ]);

    expect((await listAccounts(client)).map((account) => account.id)).toEqual(['good']);
  });

  it('reads an Account default Book that is not a valid id as none', async () => {
    await open();
    await client.transaction([
      {
        sql: `INSERT INTO accounts (id, name, account_type, currency, default_book_id, created_at, updated_at)
          VALUES ('a1', 'A', 'cash', 'CAD', ' ', 0, 0), ('a2', 'B', 'cash', 'CAD', 'home', 0, 0)`,
      },
    ]);

    expect((await listAccounts(client)).map((account) => account.defaultBookId)).toEqual([
      null,
      'home',
    ]);
  });
});
