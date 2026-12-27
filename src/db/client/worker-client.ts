import type { DbClient, SqlValue } from './db-client';
import { AnswerLostError, StorageError } from './storage-error';
import { decodeResponse, type Send, workerCalls } from './worker-calls';
import type { WorkerMessage } from './worker-protocol';

interface Pending {
  resolve(rows: Record<string, SqlValue>[]): void;
  reject(error: Error): void;
}

/**
 * The main-thread end of the database worker. Calls made before the worker has
 * opened storage wait for it; if it could not open, every call rejects with
 * the worker's raw reason, which startup turns into the Storage Failure page.
 */
export function createWorkerClient(): DbClient {
  const worker = new Worker(new URL('../worker/db-worker.ts', import.meta.url), {
    type: 'module',
  });
  const pending = new Map<number, Pending>();
  let nextId = 1;
  /** Set once the worker crashes after starting; every call then fails the same way. */
  let crashed: StorageError | undefined;

  const ready = new Promise<void>((resolve, reject) => {
    worker.addEventListener('message', (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      if (message.kind === 'boot') {
        if (message.ok) resolve();
        else reject(new Error(message.reason));
        return;
      }
      const waiting = pending.get(message.id);
      if (!waiting) return;
      pending.delete(message.id);
      try {
        waiting.resolve(decodeResponse(message));
      } catch (error) {
        waiting.reject(error as Error);
      }
    });
    const fail = (reason: string) => {
      crashed = new StorageError(reason);
      reject(crashed);
      const lost = new AnswerLostError(reason);
      for (const waiting of pending.values()) waiting.reject(lost);
      pending.clear();
    };
    worker.addEventListener('error', (event) => {
      fail(event.message || 'The database worker failed.');
    });
    worker.addEventListener('messageerror', () => {
      fail('The database worker sent a message that could not be read.');
    });
  });
  // The rejection is surfaced through each call; this keeps it from being "unhandled".
  ready.catch(() => undefined);

  const send: Send = async (build) => {
    await ready;
    if (crashed) throw crashed;
    return new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      worker.postMessage(build(id));
    });
  };

  return {
    ...workerCalls(send),
    async close() {
      try {
        await send((id) => ({ id, op: 'close' }));
      } finally {
        worker.terminate();
      }
    },
  };
}
