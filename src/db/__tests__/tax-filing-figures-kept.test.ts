// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { CurrencyCode, FiledFigures, MinorUnits } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { countCustomCurrencyUsage } from '../repositories/custom-currency-repository';
import { listTaxFilings } from '../repositories/tax-filings-repository';
import { migrate } from '../schema/migrate';
import { MIGRATIONS } from '../schema/migrations';
import { buildBackupSnapshot, computeBackupChecksum } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import type { Database } from '../startup/start-database';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { binTarget, deleteCurrency, saveCurrency } from '../testing/currency-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { asksFiledReturn, taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';

const figures = (currency: string): FiledFigures => [
  {
    currency: currency as CurrencyCode,
    collected: 15_000 as MinorUnits,
    paid: 3_000 as MinorUnits,
    income: 100_000 as MinorUnits,
    expenses: 20_000 as MinorUnits,
  },
];

let opened: Database[] = [];
afterEach(() => {
  for (const database of opened) database.tracker.stop();
  opened = [];
});

async function open() {
  const database = await openBinDatabase();
  opened.push(database);
  return database;
}

const spoilStatement = (text: string) => ({
  sql: 'UPDATE tax_filings SET filed_figures = ?',
  params: [text],
});

/** Restores a Backup of `source` on a new Device, after `change` to its filing row. */
async function carried(source: Database, change: Record<string, unknown> = {}) {
  const file = await buildBackupSnapshot(source.client);
  const rows = file.data.tax_filings.map((row) => ({ ...row, ...change }));
  const data = { ...file.data, tax_filings: rows };
  const checksum = await computeBackupChecksum(data);
  const rawText = JSON.stringify({ ...file, data, checksum });
  const target = await open();
  const result = await restoreBackupSnapshot(target, { rawText });
  expect(result.ok).toBe(true);
  return target;
}

const read = async ({ client }: Database) => await listTaxFilings(client);

const isAsked = async (database: Database) => asksFiledReturn(await read(database));

describe('kept figures in a Backup', () => {
  it.each([
    ['figures', figures('CAD')],
    ['null', null],
    ['an empty list', []],
  ])('come through there and back: %s', async (_name, filedFigures) => {
    const source = await open();
    await writeBin(source, [taxFilingStatement(testTaxFiling('q3', { filedFigures }))]);
    expect((await read(await carried(source)))[0]?.filedFigures).toEqual(filedFigures);
  });

  it.each(['0.1.23', '0.1.24'])('are null for the filing of the %s sample', async (version) => {
    const path = join(__dirname, 'fixtures', 'format-1', version, 'backup.json');
    const rawText = readFileSync(path, 'utf8');
    expect(rawText).toContain('sample-tax-filing');
    expect(rawText).not.toContain('filed_figures');
    const database = await open();
    expect((await restoreBackupSnapshot(database, { rawText })).ok).toBe(true);
    expect((await read(database)).map((f) => f.filedFigures)).toEqual([null]);
  });

  it.each([
    ['broken JSON', '[{'],
    ['a fraction', '[{"currency":"CAD","collected":1.5,"paid":0,"income":0,"expenses":0}]'],
    ['not text at all', 5],
  ])('read as null and keep the filing, row and Backup alike: %s', async (_name, bad) => {
    const source = await open();
    await writeBin(source, [taxFilingStatement(testTaxFiling('q3'))]);
    if (typeof bad === 'string') {
      await writeBin(source, [spoilStatement(bad)]);
      expect((await read(source)).map((f) => f.filedFigures)).toEqual([null]);
      expect(await isAsked(source)).toBe(true);
    }
    const target = await carried(source, { filed_figures: bad });
    expect((await read(target)).map((f) => f.filedFigures)).toEqual([null]);
    expect(await isAsked(target)).toBe(true);
  });
});

describe('a Custom Currency that only kept figures hold', () => {
  const filing = testTaxFiling('q3', { filedFigures: figures('PTS') });

  async function openWithCoin(filedFigures: FiledFigures | null) {
    const client = await createMemoryClient();
    await migrate(client);
    await saveCurrency(client, 'pts', 2, 100);
    await client.transaction([taxFilingStatement({ ...filing, filedFigures })]);
    return client;
  }

  /** Tries to change code and decimals, then to delete; returns what is left. */
  async function meddle(client: DbClient) {
    await saveCurrency(client, 'ABC', 0, 200);
    const rows = await client.query('SELECT code, exponent FROM custom_currencies');
    return { rows, left: (await deleteCurrency(client)).left };
  }

  const locked = { rows: [{ code: 'pts', exponent: 2 }], left: ['PTS'] };

  it('keeps its code and decimals and is not deleted', async () => {
    const client = await openWithCoin(figures('PTS'));
    expect(await countCustomCurrencyUsage(client, 'PTS' as CurrencyCode)).toBe(1);
    expect(await meddle(client)).toEqual(locked);
  });

  it('stays so with the filing in Recently Deleted, and is free once that is gone', async () => {
    const client = await openWithCoin(figures('PTS'));
    await binTarget(client, { type: 'tax-filing', filing, bookName: null });
    await client.transaction([{ sql: 'DELETE FROM tax_filings' }]);
    expect(await meddle(client)).toEqual(locked);

    await client.transaction([{ sql: 'DELETE FROM recently_deleted' }]);
    expect((await meddle(client)).left).toEqual([]);
  });

  it.each([
    ['null', null, null],
    ['an empty list', [], null],
    ['broken', null, '[{"currency":"PTS"'],
  ])('is not locked by figures that are %s', async (_name, filedFigures, text) => {
    const client = await openWithCoin(filedFigures);
    if (text !== null) await client.transaction([spoilStatement(text)]);
    expect((await meddle(client)).left).toEqual([]);
  });
});

it('a database with filings migrates with every old row unchanged and no figures', async () => {
  const client = await createMemoryClient();
  const before = MIGRATIONS.filter((m) => m.id !== '0441-tax-filing-figures');
  await migrate(client, before);
  await client.transaction([
    {
      sql: `INSERT INTO tax_filings VALUES ('q1', '2026-01-01', '2026-03-31', '2026-04-15',
        'HST', 'studio', 'Sent online', 5, 6), ('q2', '2026-04-01', '2026-06-30', '2026-07-15',
        NULL, NULL, NULL, 7, 8)`,
    },
  ]);
  const all = 'SELECT * FROM tax_filings ORDER BY id';
  const old = await client.query(all);

  expect((await migrate(client)).ok).toBe(true);

  expect(await client.query(all)).toEqual(old.map((row) => ({ ...row, filed_figures: null })));
  expect((await listTaxFilings(client)).map((f) => f.filedFigures)).toEqual([null, null]);
  await client.close();
});
