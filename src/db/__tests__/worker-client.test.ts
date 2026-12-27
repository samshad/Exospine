// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RefusedWriteError } from '../client/refused-write-error';
import { createWorkerClient } from '../client/worker-client';
import { StorageError } from '../client/storage-error';

type Listener = (event: unknown) => void;

class FakeWorker {
  static last: FakeWorker | undefined;
  readonly posted: unknown[] = [];
  private readonly listeners = new Map<string, Listener[]>();

  constructor() {
    FakeWorker.last = this;
  }

  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  postMessage(message: unknown): void {
    this.posted.push(message);
  }

  terminated = false;

  terminate(): void {
    this.terminated = true;
  }

  emit(type: string, event: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

function start() {
  vi.stubGlobal('Worker', FakeWorker);
  const client = createWorkerClient();
  const worker = FakeWorker.last;
  if (!worker) throw new Error('no worker was created');
  worker.emit('message', { data: { kind: 'boot', ok: true } });
  return { client, worker };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it('rejects a refused write with its own error, which carries the whole refusal', async () => {
  const { client, worker } = start();
  const waiting = client.transaction([]);
  await vi.waitFor(() => {
    expect(worker.posted).toHaveLength(1);
  });
  const refused = { code: 'account-gone', item: { type: 'loan', name: 'Car' }, others: 2 };

  worker.emit('message', { data: { kind: 'response', id: 1, ok: false, refused } });

  await expect(waiting).rejects.toBeInstanceOf(RefusedWriteError);
  await expect(waiting).rejects.toMatchObject({ kind: 'refused', refused });
});

it('gives the rows of its own answer, and ignores one for a call it never made', async () => {
  const { client, worker } = start();
  const waiting = client.query('SELECT 1 AS n');
  await vi.waitFor(() => {
    expect(worker.posted).toHaveLength(1);
  });

  worker.emit('message', { data: { kind: 'response', id: 9, ok: false, reason: 'not mine' } });
  worker.emit('message', { data: { kind: 'response', id: 1, ok: true, rows: [{ n: 1 }] } });

  await expect(waiting).resolves.toEqual([{ n: 1 }]);
});

it('rejects any other failed answer with a plain error that says the reason', async () => {
  const { client, worker } = start();
  const waiting = client.query('SELEC');
  await vi.waitFor(() => {
    expect(worker.posted).toHaveLength(1);
  });

  worker.emit('message', { data: { kind: 'response', id: 1, ok: false, reason: 'syntax error' } });

  await expect(waiting).rejects.toThrow('syntax error');
  await expect(waiting).rejects.not.toBeInstanceOf(RefusedWriteError);
});

describe('the worker client when the worker dies after starting', () => {
  it('rejects a waiting call, and every later call, with the error message', async () => {
    const { client, worker } = start();
    const waiting = client.query('SELECT 1');
    await vi.waitFor(() => {
      expect(worker.posted).toHaveLength(1);
    });

    worker.emit('error', { message: 'worker crashed' });

    await expect(waiting).rejects.toBeInstanceOf(StorageError);
    await expect(waiting).rejects.toMatchObject({ kind: 'storage', reason: 'worker crashed' });
    await expect(client.query('SELECT 2')).rejects.toMatchObject({
      kind: 'storage',
      reason: 'worker crashed',
    });
    await expect(client.transaction([])).rejects.toMatchObject({ reason: 'worker crashed' });
  });

  it('treats a message that cannot be read the same way', async () => {
    const { client, worker } = start();
    const waiting = client.query('SELECT 1');
    await vi.waitFor(() => {
      expect(worker.posted).toHaveLength(1);
    });

    worker.emit('messageerror', {});

    await expect(waiting).rejects.toBeInstanceOf(StorageError);
    await expect(client.query('SELECT 2')).rejects.toBeInstanceOf(StorageError);
  });
});
