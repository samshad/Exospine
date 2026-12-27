import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

import type { DbClient } from '../client/db-client';
import { decodeResponse, type Send, workerCalls } from '../client/worker-calls';
import { answer, createEngine } from '../worker/sqlite-engine';

/** Runs `work` now; a throw becomes a rejection, like a worker round trip would. */
function settle<T>(work: () => T): Promise<T> {
  return new Promise((resolve) => {
    resolve(work());
  });
}

/** A memory database that can also hand out its bytes. Tests only. */
export interface MemoryClient extends DbClient {
  /** The whole database as one SQLite file image. */
  readonly exportImage: () => Uint8Array;
}

/**
 * A real SQLite database in memory, behind the same interface as the worker. Tests only.
 * With an `image` (a file made by `exportImage`), the database starts from those bytes.
 */
export async function createMemoryClient(image?: Uint8Array): Promise<MemoryClient> {
  const sqlite3 = await sqlite3InitModule();
  const db = new sqlite3.oo1.DB(':memory:', 'cw');
  if (image !== undefined) {
    const code = sqlite3.capi.sqlite3_deserialize(
      db.pointer ?? 0,
      'main',
      sqlite3.wasm.allocFromTypedArray(image),
      image.byteLength,
      image.byteLength,
      sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE,
    );
    if (code !== 0)
      throw new Error(`Could not open the database image (SQLite code ${String(code)}).`);
  }
  const engine = createEngine(db);
  let nextId = 1;
  /** The worker's road: the request is cloned over, answered, and the answer cloned back. */
  const send: Send = (build) =>
    settle(() => {
      const request = structuredClone(build(nextId++));
      return decodeResponse(structuredClone(answer(engine, request)));
    });

  return {
    exportImage: () => sqlite3.capi.sqlite3_js_db_export(db),
    ...workerCalls(send),
    async close() {
      await send((id) => ({ id, op: 'close' }));
    },
  };
}
