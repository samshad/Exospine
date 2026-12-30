import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useReadThenWrite } from '../hooks/read-then-write';
import { saveKeys } from '../save/save-keys';
import { startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

async function start() {
  const started = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: createMemoryClient,
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (started.kind !== 'ready') throw new Error('database did not start');
  return started.database;
}

const KEY = saveKeys.savedReportAction('test');
const WRITE = { sql: 'CREATE TABLE IF NOT EXISTS after_write_probe (id TEXT)', params: [] };

describe('useReadThenWrite afterWrite', () => {
  it('skips afterWrite when the plan writes nothing (a refusal)', async () => {
    const database = await start();
    const afterWrite = vi.fn(() => Promise.resolve('checked'));
    const { result } = renderHook(
      () =>
        useReadThenWrite(
          () => Promise.resolve({ key: KEY, statements: [], result: 'refused' }),
          [],
          afterWrite,
        ),
      { wrapper: wrapperFor(database) },
    );
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.mutateAsync(undefined);
    });
    expect(outcome).toBe('refused');
    expect(afterWrite).not.toHaveBeenCalled();
  });

  it('runs afterWrite after the statements are written and returns its result', async () => {
    const database = await start();
    const afterWrite = vi.fn(
      async (client: typeof database.client, _input: undefined, planned: string) => {
        const rows = await client.query(
          "SELECT name FROM sqlite_master WHERE name = 'after_write_probe'",
        );
        return rows.length === 1 ? `${planned}+checked` : planned;
      },
    );
    const { result } = renderHook(
      () =>
        useReadThenWrite(
          () => Promise.resolve({ key: KEY, statements: [WRITE], result: 'written' }),
          [],
          afterWrite,
        ),
      { wrapper: wrapperFor(database) },
    );
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.mutateAsync(undefined);
    });
    expect(outcome).toBe('written+checked');
    expect(afterWrite).toHaveBeenCalledOnce();
  });
});
