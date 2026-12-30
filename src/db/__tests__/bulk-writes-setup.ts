import { type AccountId, type Entry, utcMillis } from '@/domain';

import { getSelectionRows } from '../repositories/selection-rows';
import { type Database, startDatabase } from '../startup/start-database';
import { testEntry } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

export async function openDatabase(): Promise<Database> {
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: createMemoryClient,
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  return result.database;
}

export const entry = (id: string, overrides: Partial<Entry> = {}): Entry =>
  testEntry({ id: id as Entry['id'], updatedAt: utcMillis(2000), ...overrides });

export const pair = (
  group: string,
  accountOut: AccountId,
  accountIn: AccountId,
): [Entry, Entry] => [
  entry(`${group}-out`, {
    transferGroup: group,
    kind: 'transfer',
    direction: 'outflow',
    accountId: accountOut,
    categoryId: null,
  }),
  entry(`${group}-in`, {
    transferGroup: group,
    kind: 'transfer',
    direction: 'inflow',
    accountId: accountIn,
    categoryId: null,
  }),
];

export const markerCount = (database: Database) =>
  database.client.query<{ n: number }>('SELECT COUNT(*) AS n FROM delete_markers');

export async function selectionOf(database: Database, keys: string[]) {
  return getSelectionRows(database.client, keys);
}
