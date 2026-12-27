// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;

afterEach(async () => {
  await client.close();
});

describe('memory client (real SQLite from @sqlite.org/sqlite-wasm)', () => {
  it('runs a query with bound parameters', async () => {
    client = await createMemoryClient();
    const rows = await client.query<{ sum: number; word: string }>(
      'SELECT ? + ? AS sum, ? AS word',
      [2, 3, 'hi'],
    );
    expect(rows).toEqual([{ sum: 5, word: 'hi' }]);
  });

  it('rolls the whole batch back when one statement fails', async () => {
    client = await createMemoryClient();
    await client.transaction([{ sql: 'CREATE TABLE t (id TEXT PRIMARY KEY)' }]);

    await expect(
      client.transaction([
        { sql: 'INSERT INTO t (id) VALUES (?)', params: ['a'] },
        { sql: 'INSERT INTO t (id) VALUES (?)', params: ['a'] },
      ]),
    ).rejects.toThrow();

    expect(await client.query('SELECT id FROM t')).toEqual([]);
  });

  it('rejects, rather than throws, for bad SQL', async () => {
    client = await createMemoryClient();
    await expect(client.query('SELEC nonsense')).rejects.toThrow();
  });
});
