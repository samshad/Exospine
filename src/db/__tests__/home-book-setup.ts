import { expect } from 'vitest';

import { clearThisDevice } from '../snapshot/clear-device';
import { buildBackupSnapshot, computeBackupChecksum } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { type Database, startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { buildFormatSample } from '../testing/format-sample';
import { createMemoryClient, type MemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

/** The row as migration 0100 makes it on a new Device. */
export const HOME_ROW = {
  id: 'home',
  name: 'Home',
  kind: 'personal',
  colour: null,
  icon: null,
  sort_order: 0,
  is_default: 1,
  is_archived: 0,
  created_at: 0,
  updated_at: 0,
};

/** Starts the app's database on `client`; a new one in memory when none is given. */
export async function startOn(client: MemoryClient): Promise<Database> {
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: () => Promise.resolve(client),
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  return result.database;
}

export async function open(image?: Uint8Array) {
  const client = await createMemoryClient(image);
  return { database: await startOn(client), client };
}

export const bookRows = (client: MemoryClient) => client.query('SELECT * FROM books ORDER BY id');

/** A filled Device with Home and a business Book. */
export async function filledDevice() {
  const sample = await buildFormatSample();
  const opened = await open(sample.database);
  const before = await bookRows(opened.client);
  expect(before).toHaveLength(2);
  expect(before).toContainEqual(HOME_ROW);
  return opened;
}

/** A filled Device, then cleared. */
export async function clearedDevice() {
  const opened = await filledDevice();
  await clearThisDevice(opened.database.tracker);
  expect(await opened.client.query('SELECT id FROM accounts')).toEqual([]);
  return opened;
}

type BackupBooks = Awaited<ReturnType<typeof buildBackupSnapshot>>['data']['books'];

/** Restores the Device's own Backup, with `change` applied to the Books of the file. */
export async function restoreWithBooks(
  from: { database: Database; client: MemoryClient },
  change: (books: BackupBooks) => BackupBooks,
  into = from.database,
) {
  const full = await buildBackupSnapshot(from.client);
  const data = { ...full.data, books: change(full.data.books) };
  const checksum = await computeBackupChecksum(data);
  return restoreBackupSnapshot(into, { rawText: JSON.stringify({ ...full, data, checksum }) });
}
