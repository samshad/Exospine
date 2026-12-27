import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  type BookId,
  type CivilDate,
  SYNCED_BACKUP_TABLES,
  type TaxFiling,
  utcMillis,
  validateBackupEnvelope,
} from '@/domain';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Statement } from '../client/db-client';
import { useTaxFilings } from '../hooks/use-tax-filings';
import { listTaxFilings } from '../repositories/tax-filings-repository';
import { saveKeys } from '../save/save-keys';
import { clearThisDevice } from '../snapshot/clear-device';
import { buildBackupSnapshot, computeBackupChecksum } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import type { Database } from '../startup/start-database';
import { buildFormatSample, wrapperFor } from '../testing';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';
import { openBinDatabase as openReadyDatabase } from '../testing/bin-fixture';

afterEach(() => {
  vi.restoreAllMocks();
});

/** A filing with every field set, so a lost one shows. */
const filing = (id: string, over: Partial<TaxFiling> = {}): TaxFiling =>
  testTaxFiling(id, {
    taxLabel: 'HST',
    note: 'Sent online',
    createdAt: utcMillis(5),
    updatedAt: utcMillis(6),
    ...over,
  });

const row = (id: string, bookId: string | null = null): Statement =>
  taxFilingStatement(filing(id, { bookId: bookId as BookId | null }));

const write = (database: Database, statements: readonly Statement[]) =>
  database.tracker.write(saveKeys.preference('seed-filings'), statements);

async function restored(rawText: string, over: readonly Statement[] = []): Promise<Database> {
  const database = await openReadyDatabase();
  if (over.length > 0) await write(database, over);
  expect((await restoreBackupSnapshot(database, { rawText })).ok).toBe(true);
  return database;
}

describe('listTaxFilings', () => {
  it('reads every field of a stored filing, oldest period first', async () => {
    const database = await openReadyDatabase();
    const year = filing('y2025', {
      periodStart: '2025-01-01' as CivilDate,
      periodEnd: '2025-12-31' as CivilDate,
      taxLabel: null,
      bookId: 'shop' as BookId,
      note: null,
    });
    await write(database, [row('q3'), taxFilingStatement(year)]);
    expect(await listTaxFilings(database.client)).toEqual([year, filing('q3')]);
  });

  it('a failed read is an error for the caller of the hook, never an empty list', async () => {
    const database = await openReadyDatabase();
    vi.spyOn(database.client, 'query').mockRejectedValue(new Error('read failed'));
    const { result } = renderHook(() => useTaxFilings(), { wrapper: wrapperFor(database) });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.data).toBeUndefined();
  });
});

describe('Tax Filings in a Backup', () => {
  it('a restore brings them back with every field and replaces the ones on the Device', async () => {
    const source = await openReadyDatabase();
    await write(source, [row('q3')]);
    const rawText = JSON.stringify(await buildBackupSnapshot(source.client));
    expect(validateBackupEnvelope(JSON.parse(rawText)).ok).toBe(true);

    const other = await restored(rawText, [row('gone')]);
    expect(await listTaxFilings(other.client)).toEqual([filing('q3')]);
  });

  it('the 0.1 fixture, which has no tax_filings, restores with none', async () => {
    const rawText = readFileSync(
      join(__dirname, 'fixtures', 'format-1', '0.1.0', 'backup.json'),
      'utf8',
    );
    expect(rawText).not.toContain('tax_filings');
    const database = await restored(rawText, [row('gone')]);
    expect(await listTaxFilings(database.client)).toEqual([]);
  });

  it('a filing whose Book is missing is refused as a broken reference that names it', async () => {
    const source = await openReadyDatabase();
    await write(source, [row('lost', 'no-such-book')]);
    const rawText = JSON.stringify(await buildBackupSnapshot(source.client));
    const result = await restoreBackupSnapshot(await openReadyDatabase(), { rawText });
    expect(result).toEqual({
      ok: false,
      error: {
        code: 'broken-reference',
        message: 'Tax Filing "lost" references missing Book "no-such-book"',
      },
    });
  });

  it('a filing for Home restores', async () => {
    const source = await openReadyDatabase();
    await write(source, [row('home-filing', 'home')]);
    const snapshot = await buildBackupSnapshot(source.client);
    const data = { ...snapshot.data, books: [] };
    const rawText = JSON.stringify({
      ...snapshot,
      data,
      checksum: await computeBackupChecksum(data),
    });
    expect((await listTaxFilings((await restored(rawText)).client)).length).toBe(1);
  });

  it('a restore empties and fills every Backup table', async () => {
    const source = await openReadyDatabase();
    const sample = await buildFormatSample();
    expect((await restoreBackupSnapshot(source, { rawText: sample.backup })).ok).toBe(true);
    await write(source, [row('q3')]);
    const snapshot = await buildBackupSnapshot(source.client);

    const other = await openReadyDatabase();
    const spy = vi.spyOn(other.tracker, 'write');
    await restoreBackupSnapshot(other, { rawText: JSON.stringify(snapshot) });
    const sql = spy.mock.calls.flatMap(([, statements]) => statements.map((s) => s.sql));
    for (const table of SYNCED_BACKUP_TABLES) {
      expect(snapshot.data[table].length, table).toBeGreaterThan(0);
      expect(sql, table).toContain(`DELETE FROM ${table}`);
      expect(
        sql.some((s) => s.startsWith(`INSERT INTO ${table} (`)),
        table,
      ).toBe(true);
    }
  });

  it('clearing the Device empties the table', async () => {
    const database = await openReadyDatabase();
    await write(database, [row('q3')]);
    await clearThisDevice(database.tracker);
    expect(await listTaxFilings(database.client)).toEqual([]);
  });
});
