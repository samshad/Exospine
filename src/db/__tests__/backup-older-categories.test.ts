/// <reference types="node" />
// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { seedSaved } from '@/test/seed-saved';
import type { CurrencyCode } from '@/domain';
import { describe, expect, it } from 'vitest';

import type { SqlValue } from '../client/db-client';
import { saveKeys } from '../save/save-keys';
import { buildBackupSnapshot, computeBackupChecksum } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { startDatabase } from '../startup/start-database';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient, type MemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { firstRunSeed, newPersonSeed } from '../testing/seeds';

const ROOT = join(__dirname, 'fixtures', 'format-1');
const BDT = 'BDT' as CurrencyCode;

type Row = Record<string, SqlValue>;

const CATEGORY_FIELDS = [
  'id',
  'name',
  'kind',
  'parent_id',
  'sort_order',
  'colour',
  'icon',
  'emoji',
  'is_archived',
];
const ENTRY_FIELDS = [
  'id',
  'amount',
  'occurred_on',
  'account_id',
  'currency',
  'category_id',
  'subcategory_id',
];

// The 30 main Categories of the full list, from ready-made-categories-list.json.
const FULL_MAIN_NAMES = [
  'Groceries',
  'Dining Out',
  'Bills and Utilities',
  'Housing',
  'Health',
  'Car',
  'Shopping',
  'Other Expense',
  'House and Garden',
  'Personal Care',
  'Clothing',
  'Transport',
  'Travel',
  'Entertainment',
  'Hobbies and Sports',
  'Children',
  'Pets',
  'Education',
  'Gifts and Giving',
  'Insurance',
  'Bank, Tax and Legal',
  'Business Costs',
  'Salary',
  'Pension and Retirement',
  'Government Benefits',
  'Business Income',
  'Savings and Investments',
  'Rental Income',
  'Family and Gifts',
  'Other Income',
];

const folders = readdirSync(ROOT, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

function backupText(folder: string): string {
  return readFileSync(join(ROOT, folder, 'backup.json'), 'utf8');
}

function fileData(folder: string): { categories: Row[]; entries: Row[] } {
  return (JSON.parse(backupText(folder)) as { data: { categories: Row[]; entries: Row[] } }).data;
}

/** The named fields of every row, in id order. */
function pick(rows: readonly Row[], fields: readonly string[]) {
  return rows
    .map((row) => Object.fromEntries(fields.map((field) => [field, row[field]])))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

async function startOn(client: MemoryClient) {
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

async function device(seed: typeof newPersonSeed) {
  const client = await createMemoryClient();
  const database = await startOn(client);
  await seedSaved(database.tracker.write(saveKeys.backupRestore, seed(BDT)));
  return { client, database };
}

const categoriesOf = (client: MemoryClient) => client.query<Row>('SELECT * FROM categories');
const entriesOf = (client: MemoryClient) => client.query<Row>('SELECT * FROM entries');

async function restoreOnFullList(folder: string) {
  const here = await device(newPersonSeed);
  expect(await categoriesOf(here.client)).toHaveLength(272);
  const result = await restoreBackupSnapshot(here.database, { rawText: backupText(folder) });
  expect(result).toMatchObject({ ok: true });
  return here;
}

describe('R25, plan §10 old data: an older Backup restores as it was', () => {
  it('finds stored Backups to restore', () => {
    expect(folders).toEqual(
      expect.arrayContaining(['0.1.0', '0.1.23', '0.1.24', '0.2.0-dev', '1.5.0', 'data-17']),
    );
  });

  it('keeps the colour, emoji and archived mark that its own Categories had', async () => {
    const backup = JSON.parse(backupText('data-17')) as {
      data: { categories: Row[] } & Record<string, unknown>;
    };
    const data = {
      ...backup.data,
      categories: [
        ...backup.data.categories.map((row) =>
          row.id === 'demo-cat-pets' ? { ...row, colour: 0xff2e7d32, emoji: '🐾' } : row,
        ),
        // No stored Backup has an unused own Category, so this one is added and archived.
        {
          id: 'own-cat-fishing',
          name: 'Fishing',
          kind: 'expense',
          parent_id: null,
          colour: null,
          icon: null,
          emoji: null,
          sort_order: 10,
          is_archived: 1,
          created_at: 1_765_000_000_000,
          updated_at: 1_765_000_000_000,
        },
      ],
    };
    const checksum = await computeBackupChecksum(data);
    const { database, client } = await device(newPersonSeed);

    const rawText = JSON.stringify({ ...backup, data, checksum });
    const result = await restoreBackupSnapshot(database, { rawText });

    expect(result).toMatchObject({ ok: true });
    const rows = await categoriesOf(client);
    expect(rows.find((row) => row.id === 'demo-cat-pets')).toMatchObject({
      name: 'Pets',
      colour: 0xff2e7d32,
      emoji: '🐾',
      is_archived: 0,
    });
    expect(rows.find((row) => row.id === 'own-cat-fishing')).toMatchObject({
      name: 'Fishing',
      is_archived: 1,
    });
  });

  describe.each(folders)('the %s Backup on a Device with the full list', (folder) => {
    it('shows only its own Categories, with names, places and Kind', async () => {
      const { client } = await restoreOnFullList(folder);
      const expected = fileData(folder).categories;
      expect(expected.length).toBeGreaterThan(0);
      expect(pick(await categoriesOf(client), CATEGORY_FIELDS)).toEqual(
        pick(expected, CATEGORY_FIELDS),
      );
    });

    it('keeps each Entry with its amount, date, Account, currency and Category', async () => {
      const { client } = await restoreOnFullList(folder);
      const expected = fileData(folder).entries;
      expect(expected.length).toBeGreaterThan(0);
      expect(pick(await entriesOf(client), ENTRY_FIELDS)).toEqual(pick(expected, ENTRY_FIELDS));
    });

    it('gains no Category when the app is started again', async () => {
      const { client } = await restoreOnFullList(folder);
      const again = await createMemoryClient(client.exportImage());
      await startOn(again);
      expect(pick(await categoriesOf(again), CATEGORY_FIELDS)).toEqual(
        pick(fileData(folder).categories, CATEGORY_FIELDS),
      );
    });
  });
});

describe('plan §10: a Backup of the full list on a Device with the old 12', () => {
  it('shows all 272 Categories, each once', async () => {
    const from = await device(newPersonSeed);
    const to = await device(firstRunSeed);
    expect(await categoriesOf(to.client)).toHaveLength(12);
    const rawText = JSON.stringify(await buildBackupSnapshot(from.database.client));

    const result = await restoreBackupSnapshot(to.database, { rawText });

    expect(result).toMatchObject({ ok: true });
    const rows = await categoriesOf(to.client);
    expect(rows).toHaveLength(272);
    expect(new Set(rows.map((row) => row.id)).size).toBe(272);
    const places = rows.map((row) => JSON.stringify([row.parent_id, row.kind, row.name]));
    expect(new Set(places).size).toBe(272);
    const main = rows.filter((row) => row.parent_id === null);
    expect(main.map((row) => row.name).sort()).toEqual([...FULL_MAIN_NAMES].sort());
    expect(pick(rows, CATEGORY_FIELDS)).toEqual(
      pick(await categoriesOf(from.client), CATEGORY_FIELDS),
    );
  });
});
