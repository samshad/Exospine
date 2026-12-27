/// <reference lib="webworker" />
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

import { errorMessage } from '../client/error-message';
import type { WorkerMessage, WorkerRequest } from '../client/worker-protocol';
import { poolOptions } from './pool-options';
import { OPEN_RETRY, retryOpen } from './retry-open';
import { answer, createEngine, type Engine } from './sqlite-engine';

const FILE = '/exospine.sqlite3';

function post(message: WorkerMessage): void {
  self.postMessage(message);
}

/** Opens SQLite on `opfs-sahpool` (no cross-origin isolation needed). */
async function openEngine(): Promise<Engine> {
  const sqlite3 = await sqlite3InitModule();
  const pool = await retryOpen(
    (retry) => sqlite3.installOpfsSAHPoolVfs(poolOptions({ retry })),
    (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    OPEN_RETRY,
  );
  return createEngine(new pool.OpfsSAHPoolDb(FILE));
}

const booting = openEngine().then(
  (engine) => {
    post({ kind: 'boot', ok: true });
    return engine;
  },
  (error: unknown) => {
    post({ kind: 'boot', ok: false, reason: errorMessage(error) });
    return undefined;
  },
);

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  void booting.then((engine) => {
    if (!engine) return;
    post({ kind: 'response', ...answer(engine, event.data) });
  });
});
