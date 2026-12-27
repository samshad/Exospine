// @vitest-environment node
import type { AccountId, EntryId } from '@/domain';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { SqlValue } from '../client/db-client';
import { RefusedWriteError } from '../client/refused-write-error';
import { createEntryStatement } from '../repositories/entries-repository';
import { migrate } from '../schema/migrate';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient, type MemoryClient } from '../testing/memory-client';
import { createEngine } from '../worker/sqlite-engine';

const INSERT = 'INSERT INTO t (id) VALUES (?)';
/** A value no worker can be sent. */
const UNSENDABLE = (() => 1) as unknown as SqlValue;

let client: MemoryClient;
beforeEach(async () => {
  client = await createMemoryClient();
  await client.transaction([{ sql: 'CREATE TABLE t (id TEXT PRIMARY KEY)' }]);
});
afterEach(() => client.close());

const failure = (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    () => 'no failure',
    (reason: unknown) => reason,
  );

/** What the engine itself throws for the same key written twice. */
async function rawConstraintError(): Promise<Error> {
  const sqlite3 = await sqlite3InitModule();
  const engine = createEngine(new sqlite3.oo1.DB(':memory:', 'cw'));
  engine.query('CREATE TABLE t (id TEXT PRIMARY KEY)', []);
  engine.query(INSERT, ['a']);
  try {
    engine.query(INSERT, ['a']);
  } catch (error) {
    if (error instanceof Error) return error;
  }
  throw new Error('the engine accepted the same key twice');
}

describe('the memory client takes the same road as the worker', () => {
  it('rejects a value in a query that a worker cannot be sent', async () => {
    await expect(client.query('SELECT ?', [UNSENDABLE])).rejects.toMatchObject({
      name: 'DataCloneError',
    });
  });

  it('rejects a value in a transaction that a worker cannot be sent, and writes nothing', async () => {
    const call = client.transaction([
      { sql: INSERT, params: ['a'] },
      { sql: INSERT, params: [UNSENDABLE] },
    ]);

    await expect(call).rejects.toMatchObject({ name: 'DataCloneError' });
    expect(await client.query('SELECT id FROM t')).toEqual([]);
  });

  it('rejects a refused write with its own error and its refusal', async () => {
    await migrate(client);
    await client.transaction([
      {
        sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
          VALUES ('m', 'accounts', 'gone', 0, 0, 0)`,
      },
    ]);

    const error = await failure(
      client.transaction([
        createEntryStatement(
          testEntry({ id: 'e' as EntryId, accountId: 'gone' as AccountId, title: 'Groceries' }),
        ),
      ]),
    );

    expect(error).toBeInstanceOf(RefusedWriteError);
    expect((error as RefusedWriteError).refused).toMatchObject({
      code: 'account-gone',
      item: { type: 'entry', title: 'Groceries' },
    });
  });

  it('gives an SQLite error as a plain Error with the same message and nothing else', async () => {
    const raw = await rawConstraintError();
    expect(raw).toHaveProperty('resultCode');
    await client.query(INSERT, ['a']);

    const error = await failure(client.query(INSERT, ['a']));

    expect(Object.getPrototypeOf(error)).toBe(Error.prototype);
    expect((error as Error).message).toBe(raw.message);
    expect(error).not.toHaveProperty('resultCode');
  });

  it('keeps what was sent when the caller changes their array afterwards', async () => {
    const params = ['a'];
    const statements = [{ sql: INSERT, params }];

    const call = client.transaction(statements);
    params[0] = 'b';
    statements.push({ sql: INSERT, params: ['c'] });
    await call;

    expect(await client.query('SELECT id FROM t')).toEqual([{ id: 'a' }]);
  });

  it('hands out rows that the caller can change without changing the next answer', async () => {
    await client.query(INSERT, ['a']);
    const rows = await client.query<{ id: string }>('SELECT id FROM t');
    for (const row of rows) row.id = 'changed';

    expect(await client.query('SELECT id FROM t')).toEqual([{ id: 'a' }]);
  });
});
