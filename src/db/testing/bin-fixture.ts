import {
  type Account,
  type AccountId,
  buildDeleteBundle,
  type CurrencyCode,
  type Entry,
  type EntryId,
  utcMillis,
} from '@/domain';

import type { DbClient } from '../client/db-client';
import { createEntryStatement } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { type Database, startDatabase } from '../startup/start-database';
import { testEntry } from './entry-fixture';
import { createFakeDrive } from './fake-drive';
import { createFakeLoginPort } from './fake-login-port';
import { fixedOwnership } from './fake-tabs';
import { createMemoryClient } from './memory-client';
import { createMemoryStorage } from './memory-storage';
import { firstRunSeed } from './seeds';

export const DAY = 86_400_000;

/**
 * A started in-memory database with the first-run seed (Cash Account); pass `openClient` to keep
 * hold of its storage, `ownership` to hand it over, `counts` to see what the next start says was lost.
 */
export async function openBinDatabase(
  openClient: () => Promise<DbClient> = () => createMemoryClient(),
  ownership = fixedOwnership(),
  counts = createMemoryStorage(),
): Promise<Database> {
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership,
    openClient,
    requestPersistence: () => Promise.resolve(),
    storage: counts,
    login: createFakeLoginPort(),
    drive: () => Promise.resolve(createFakeDrive()),
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  await result.database.tracker.write('entry:seed', firstRunSeed('CAD' as CurrencyCode));
  return result.database;
}

export const binEntry = (id: string, over: Partial<Entry> = {}): Entry =>
  testEntry({ id: id as EntryId, categoryId: null, updatedAt: utcMillis(2000), ...over });

export const binAccount = (id: string): Account => ({
  id: id as AccountId,
  name: id,
  type: 'checking',
  last4: null,
  currency: 'CAD' as CurrencyCode,
  defaultBookId: null,
  colour: null,
  sortOrder: 0,
  isDefault: false,
  isClosed: false,
});

/** Stores the Entry, then deletes it into the bin at `at`; returns the item id. */
export async function binned(database: Database, row: Entry, at = 5000, group = `g-${row.id}`) {
  await database.tracker.write(`entry:${row.id}`, [createEntryStatement(row)]);
  const bundle = buildDeleteBundle(
    [{ type: 'entry', entry: row, categoryName: null }],
    utcMillis(at),
    group,
  );
  await database.tracker.write(`entry:${row.id}`, deleteBundleStatements(bundle));
  return `${group}:${row.id}`;
}

export const writeBin = (
  database: Database,
  statements: Parameters<Database['tracker']['write']>[1],
) => database.tracker.write('recently-deleted:test', statements);

export const markerRows = (database: Pick<Database, 'client'>, table: string) =>
  database.client.query<{ row_id: string; deleted_at: number }>(
    'SELECT row_id, deleted_at FROM delete_markers WHERE table_name = ? ORDER BY row_id',
    [table],
  );
