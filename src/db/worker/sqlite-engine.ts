import { foldText, nameKey } from '@/domain';
import type { Database } from '@sqlite.org/sqlite-wasm';

import type { SqlValue, Statement, TransactionOptions } from '../client/db-client';
import { errorMessage } from '../client/error-message';
import { RefusedWriteError } from '../client/refused-write-error';
import type { WorkerRequest, WorkerResponse } from '../client/worker-protocol';
import { withLedgerCheck } from './ledger-check';

export interface Engine {
  query(sql: string, params: readonly SqlValue[]): Record<string, SqlValue>[];
  transaction(statements: readonly Statement[], options?: TransactionOptions): void;
  close(): void;
}

function toSqlValue(value: unknown): SqlValue {
  if (value === null || typeof value === 'string' || typeof value === 'number') return value;
  if (typeof value === 'bigint') {
    if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
      throw new RangeError('integer-out-of-range');
    }
    return Number(value);
  }
  throw new Error(`Unsupported SQLite value type: ${typeof value}`);
}

/** Runs SQL on an open `oo1.DB`. Shared by the Web Worker and the test client. */
export function createEngine(db: Database): Engine {
  // Search matches over folded text (accents and case ignored); NULL stays NULL.
  db.createFunction({
    name: 'fold',
    xFunc: (_ctx, value) =>
      typeof value === 'string' || typeof value === 'number' ? foldText(String(value)) : null,
    arity: 1,
    deterministic: true,
  });
  // The domain's name rule, so SQL cannot call two titles different that the app calls equal.
  db.createFunction({
    name: 'name_key',
    xFunc: (_ctx, value) =>
      typeof value === 'string' || typeof value === 'number' ? nameKey(String(value)) : null,
    arity: 1,
    deterministic: true,
  });
  const run = (sql: string, params: readonly SqlValue[]): Record<string, SqlValue>[] => {
    const rows = db.exec({
      sql,
      bind: [...params],
      rowMode: 'object',
      returnValue: 'resultRows',
    });
    return rows.map((row) =>
      Object.fromEntries(Object.entries(row).map(([key, value]) => [key, toSqlValue(value)])),
    );
  };

  return {
    query: run,
    transaction(statements, options) {
      const work = () => {
        for (const statement of statements) run(statement.sql, statement.params ?? []);
      };
      db.transaction(() => {
        if (options?.unchecked) work();
        else withLedgerCheck(run, work);
      });
    },
    close() {
      db.close();
    },
  };
}

/** Turns one worker request into one response; never throws. */
export function answer(engine: Engine, request: WorkerRequest): WorkerResponse {
  try {
    switch (request.op) {
      case 'query':
        return { id: request.id, ok: true, rows: engine.query(request.sql, request.params) };
      case 'transaction':
        engine.transaction(request.statements, request.options);
        return { id: request.id, ok: true, rows: [] };
      case 'close':
        engine.close();
        return { id: request.id, ok: true, rows: [] };
    }
  } catch (error) {
    if (error instanceof RefusedWriteError) {
      return { id: request.id, ok: false, refused: error.refused };
    }
    return {
      id: request.id,
      ok: false,
      reason: errorMessage(error),
    };
  }
}
