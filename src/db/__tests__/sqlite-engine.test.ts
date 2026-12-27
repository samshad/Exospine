// @vitest-environment node
import { describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { createMemoryClient } from '../testing/memory-client';
import { answer, createEngine } from '../worker/sqlite-engine';

describe('answer (the worker protocol on the real engine)', () => {
  it('answers a query, a transaction and a failure without throwing', async () => {
    const sqlite3 = await (await import('@sqlite.org/sqlite-wasm')).default();
    const engine = createEngine(new sqlite3.oo1.DB(':memory:', 'cw'));

    expect(
      answer(engine, {
        id: 1,
        op: 'transaction',
        statements: [{ sql: 'CREATE TABLE t (n INTEGER)' }],
      }),
    ).toEqual({ id: 1, ok: true, rows: [] });
    answer(engine, {
      id: 2,
      op: 'transaction',
      statements: [{ sql: 'INSERT INTO t (n) VALUES (?)', params: [7] }],
    });
    expect(answer(engine, { id: 3, op: 'query', sql: 'SELECT n FROM t', params: [] })).toEqual({
      id: 3,
      ok: true,
      rows: [{ n: 7 }],
    });
    const failure = answer(engine, { id: 4, op: 'query', sql: 'SELECT * FROM nope', params: [] });
    expect(failure).toMatchObject({ id: 4, ok: false });
    expect(answer(engine, { id: 5, op: 'close' })).toEqual({ id: 5, ok: true, rows: [] });
  });

  it('answers a write that breaks a rule with `refused`, not with a storage reason', async () => {
    const sqlite3 = await (await import('@sqlite.org/sqlite-wasm')).default();
    const engine = createEngine(new sqlite3.oo1.DB(':memory:', 'cw'));
    engine.query(
      `CREATE TABLE entries (id TEXT PRIMARY KEY, title TEXT, amount INTEGER, currency TEXT,
        occurred_on TEXT, direction TEXT, account_id TEXT, transfer_group TEXT, category_id TEXT,
        status TEXT, kind TEXT)`,
      [],
    );
    const onOneAccount = {
      sql: `INSERT INTO entries VALUES
        ('a', 'Move', 500, 'CAD', '2026-12-09', 'outflow', 'x', 'g', NULL, 'posted', 'transfer'),
        ('b', 'Move', 500, 'CAD', '2026-12-09', 'inflow', 'x', 'g', NULL, 'posted', 'transfer')`,
    };

    expect(answer(engine, { id: 1, op: 'transaction', statements: [onOneAccount] })).toEqual({
      id: 1,
      ok: false,
      refused: {
        code: 'transfer-broken',
        item: {
          type: 'entry',
          title: 'Move',
          amount: 500,
          currency: 'CAD',
          occurredOn: '2026-12-09',
          categoryId: null,
          transferGroup: 'g',
        },
        others: 0,
      },
    });
    expect(engine.query('SELECT id FROM entries', [])).toEqual([]);
  });

  it('refuses an integer outside the safe range instead of rounding it', async () => {
    const sqlite3 = await (await import('@sqlite.org/sqlite-wasm')).default();
    const engine = createEngine(new sqlite3.oo1.DB(':memory:', 'cw'));

    expect(engine.query('SELECT 9007199254740991 AS n', [])).toEqual([{ n: 9007199254740991 }]);
    expect(() => engine.query('SELECT 9007199254740993 AS n', [])).toThrow(
      new RangeError('integer-out-of-range'),
    );
    expect(() => engine.query('SELECT -9223372036854775807 AS n', [])).toThrow(RangeError);
  });

  it('is the same engine the memory client uses', async () => {
    const client: DbClient = await createMemoryClient();
    expect(await client.query('SELECT 1 AS one')).toEqual([{ one: 1 }]);
    await client.close();
  });
});
