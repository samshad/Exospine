// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import type { DbClient } from '../client/db-client';
import { HOME_BOOK_SQL } from '../schema/home-book';
import { startDatabase, type StartupDeps, type StartupResult } from '../startup/start-database';
import { checkStorageSupport } from '../startup/storage-support';
import { createMemoryClient } from '../testing/memory-client';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

function deps(overrides: Partial<StartupDeps> = {}, calls: string[] = []): StartupDeps {
  return {
    checkSupport: () => {
      calls.push('checkSupport');
      return Promise.resolve({ ok: true, value: true });
    },
    ownership: {
      ...fixedOwnership(),
      start: () => {
        calls.push('takeOwnership');
        return Promise.resolve('active');
      },
    },
    openClient: async () => {
      calls.push('openClient');
      return createMemoryClient();
    },
    requestPersistence: () => {
      calls.push('requestPersistence');
      return Promise.resolve();
    },
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
    ...overrides,
  };
}

function failureReason(result: StartupResult): string {
  if (result.kind !== 'storage-failure') throw new Error(`expected failure, got ${result.kind}`);
  return result.reason;
}

describe('startDatabase', () => {
  it('runs the steps in order and returns a migrated database with its preferences', async () => {
    const calls: string[] = [];
    const result = await startDatabase(deps({}, calls));

    expect(calls).toEqual(['checkSupport', 'takeOwnership', 'openClient', 'requestPersistence']);
    if (result.kind !== 'ready') throw new Error(`expected ready, got ${result.kind}`);
    const books = await result.database.client.query('SELECT id FROM books');
    expect(books).toEqual([{ id: 'home' }]);
    expect(result.database.preferences.size).toBe(0);
  });

  it('opens, reads SELECT 1, migrates, repairs Home, loads preferences, then asks for persistence', async () => {
    const calls: string[] = [];
    const openClient = async (): Promise<DbClient> => {
      calls.push('openClient');
      const inner = await createMemoryClient();
      const note = (sql: string) => {
        if (sql === 'SELECT 1') calls.push('SELECT 1');
        else if (sql === 'PRAGMA user_version') calls.push('migrate');
        else if (sql.includes('FROM device_preferences')) calls.push('preferences');
      };
      return {
        ...inner,
        query: (sql, params) => {
          note(sql);
          return inner.query(sql, params);
        },
        // Noted once it has finished; migration 0100 holds the same statement among others.
        transaction: async (statements, options) => {
          await inner.transaction(statements, options);
          if (statements.length === 1 && statements[0]?.sql === HOME_BOOK_SQL) {
            calls.push('home repair');
          }
        },
      };
    };
    await startDatabase(deps({ openClient }, calls));

    expect(calls).toEqual([
      'checkSupport',
      'takeOwnership',
      'openClient',
      'SELECT 1',
      'migrate',
      'home repair',
      'preferences',
      'requestPersistence',
    ]);
  });

  it('a failed Home repair still opens the app and is tried at the next start', async () => {
    const before = await createMemoryClient();
    await startDatabase(deps({ openClient: () => Promise.resolve(before) }));
    await before.transaction([{ sql: "DELETE FROM books WHERE id = 'home'" }]);

    const client = await createMemoryClient(before.exportImage());
    let refused = 0;
    const flaky: DbClient = {
      ...client,
      transaction: (statements) => {
        if (!statements.some((statement) => statement.sql.includes('INSERT INTO books'))) {
          return client.transaction(statements);
        }
        refused += 1;
        return Promise.reject(new Error('SQLITE_FULL: database or disk is full'));
      },
    };
    const result = await startDatabase(deps({ openClient: () => Promise.resolve(flaky) }));

    expect(result.kind).toBe('ready');
    expect(refused).toBe(1);
    expect(await client.query('SELECT id FROM books')).toEqual([]);

    const later = await createMemoryClient(client.exportImage());
    await startDatabase(deps({ openClient: () => Promise.resolve(later) }));
    expect(await later.query('SELECT id FROM books')).toEqual([{ id: 'home' }]);
  });

  it('asks the browser to persist exactly once, and ignores a refusal', async () => {
    const requestPersistence = vi.fn(() => Promise.reject(new Error('denied')));
    const result = await startDatabase(deps({ requestPersistence }));

    expect(requestPersistence).toHaveBeenCalledOnce();
    expect(result.kind).toBe('ready');
  });

  it('reports an unsupported browser without taking ownership or opening', async () => {
    const calls: string[] = [];
    const result = await startDatabase(
      deps({ checkSupport: () => Promise.resolve({ ok: false, error: 'no OPFS' }) }, calls),
    );

    expect(result).toEqual({ kind: 'storage-failure', reason: 'no OPFS' });
    expect(calls).toEqual([]);
  });

  it('parks the tab, without opening, when ownership is refused', async () => {
    const calls: string[] = [];
    const result = await startDatabase(deps({ ownership: fixedOwnership('parked') }, calls));

    expect(result.kind).toBe('parked');
    expect(calls).toEqual(['checkSupport']);
  });

  it('turns a failed open into a storage failure with the raw message', async () => {
    const result = await startDatabase(
      deps({ openClient: () => Promise.reject(new Error('NoModificationAllowedError')) }),
    );

    expect(result).toEqual({ kind: 'storage-failure', reason: 'NoModificationAllowedError' });
  });

  it('turns a failed trivial read into a storage failure and closes the client', async () => {
    const close = vi.fn(() => Promise.resolve());
    const broken: DbClient = {
      query: () => Promise.reject(new Error('disk I/O error')),
      transaction: () => Promise.resolve(),
      close,
    };
    const result = await startDatabase(deps({ openClient: () => Promise.resolve(broken) }));

    expect(result).toEqual({ kind: 'storage-failure', reason: 'disk I/O error' });
    expect(close).toHaveBeenCalledOnce();
  });

  it('shows the SQLite message when a migration fails', async () => {
    const client = await createMemoryClient();
    const real = client.transaction.bind(client);
    const flaky: DbClient = {
      ...client,
      transaction: (statements) =>
        statements.some((statement) => statement.sql.includes('CREATE TABLE books'))
          ? Promise.reject(new Error('SQLITE_FULL: database or disk is full'))
          : real(statements),
    };
    const result = await startDatabase(deps({ openClient: () => Promise.resolve(flaky) }));

    expect(failureReason(result)).toContain('SQLITE_FULL: database or disk is full');
  });

  it('shows the format numbers when the database format is newer', async () => {
    const client = await createMemoryClient();
    await client.query('PRAGMA user_version = 2');
    const result = await startDatabase(deps({ openClient: () => Promise.resolve(client) }));

    expect(failureReason(result)).toContain('database format 2, app supports 1');
  });

  it('refuses to open a database written by a newer app', async () => {
    const client = await createMemoryClient();
    await client.query('PRAGMA user_version = 1');
    await client.transaction([
      { sql: 'CREATE TABLE schema_migrations (id TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)' },
      { sql: "INSERT INTO schema_migrations VALUES ('9999-future', 1)" },
    ]);
    const result = await startDatabase(deps({ openClient: () => Promise.resolve(client) }));

    expect(failureReason(result)).toContain('unknown migration 9999-future');
    expect(await client.query('SELECT 1 AS one').catch(() => 'closed')).toBe('closed');
  });
});

describe('checkStorageSupport', () => {
  const supported = { hasWorker: true, hasOpfs: true, hasLocks: true, isSecureContext: true };

  it('accepts a browser with Workers, OPFS and a secure context', async () => {
    expect(await checkStorageSupport(supported)).toEqual({ ok: true, value: true });
  });

  it.each([
    ['hasWorker', /Web Workers/],
    ['hasOpfs', /OPFS/],
    ['hasLocks', /Web Locks/],
    ['isSecureContext', /secure/],
  ] as const)('rejects a browser missing %s', async (missing, message) => {
    const result = await checkStorageSupport({ ...supported, [missing]: false });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(message);
  });
});
