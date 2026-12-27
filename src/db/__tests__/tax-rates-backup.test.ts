// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  type TaxRate,
  type TaxRateId,
  type TaxRateRecord,
  utcMillis,
  validateBackupEnvelope,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { createTaxRateStatements, listTaxRates } from '../repositories/tax-rates-repository';
import { saveKeys } from '../save/save-keys';
import { buildBackupSnapshot, computeBackupChecksum } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { openBinDatabase as openReadyDatabase } from '../testing/bin-fixture';

const rate = (id: string, over: Partial<TaxRateRecord> = {}): TaxRateRecord => ({
  id: id as TaxRateId,
  name: id,
  label: 'HST',
  rate: 14_975 as TaxRate,
  isDefault: false,
  isArchived: false,
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
  ...over,
});

describe('Tax Rates in a Backup', () => {
  it('a Backup with two rates validates and restores them on another Device', async () => {
    const source = await openReadyDatabase();
    await source.tracker.write(saveKeys.taxRate('a' as TaxRateId), [
      ...createTaxRateStatements(rate('a', { isDefault: true }), utcMillis(100)),
      ...createTaxRateStatements(
        rate('b', { label: 'GST', rate: 5_000 as TaxRate }),
        utcMillis(200),
      ),
    ]);
    const snapshot = await buildBackupSnapshot(source.client, { exportedAt: 1_700_000_000_000 });
    expect(snapshot.data.tax_rates.map((row) => row.id)).toEqual(['a', 'b']);
    const rawText = JSON.stringify(snapshot);
    expect(validateBackupEnvelope(JSON.parse(rawText)).ok).toBe(true);

    const other = await openReadyDatabase();
    expect((await restoreBackupSnapshot(other, { rawText })).ok).toBe(true);
    expect(await listTaxRates(other.client)).toEqual(await listTaxRates(source.client));
    expect((await listTaxRates(other.client)).map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('a restore replaces the rates a Device already has', async () => {
    const source = await openReadyDatabase();
    await source.tracker.write(
      saveKeys.taxRate('a' as TaxRateId),
      createTaxRateStatements(rate('a'), utcMillis(100)),
    );
    const rawText = JSON.stringify(await buildBackupSnapshot(source.client));
    const other = await openReadyDatabase();
    await other.tracker.write(
      saveKeys.taxRate('z' as TaxRateId),
      createTaxRateStatements(rate('z'), utcMillis(5)),
    );
    expect((await restoreBackupSnapshot(other, { rawText })).ok).toBe(true);
    expect((await listTaxRates(other.client)).map((r) => r.id)).toEqual(['a']);
  });

  it('a Backup row with a rate above the domain maximum fails validation', async () => {
    const source = await openReadyDatabase();
    await source.tracker.write(
      saveKeys.taxRate('a' as TaxRateId),
      createTaxRateStatements(rate('a', { isDefault: true }), utcMillis(100)),
    );
    const snapshot = await buildBackupSnapshot(source.client, { exportedAt: 1_700_000_000_000 });
    const data = {
      ...snapshot.data,
      tax_rates: snapshot.data.tax_rates.map((row) => ({ ...row, rate: 150_000 })),
    };
    const bad = { ...snapshot, data, checksum: await computeBackupChecksum(data) };
    expect(validateBackupEnvelope(JSON.parse(JSON.stringify(bad))).ok).toBe(false);
  });

  it('the 0.1 fixture, which has no tax_rates, validates and restores with an empty list', async () => {
    const rawText = readFileSync(
      join(__dirname, 'fixtures', 'format-1', '0.1.0', 'backup.json'),
      'utf8',
    );
    expect(rawText).not.toContain('tax_rates');
    expect(validateBackupEnvelope(JSON.parse(rawText)).ok).toBe(true);
    const db = await openReadyDatabase();
    await db.tracker.write(
      saveKeys.taxRate('z' as TaxRateId),
      createTaxRateStatements(rate('z'), utcMillis(5)),
    );
    expect((await restoreBackupSnapshot(db, { rawText })).ok).toBe(true);
    expect(await listTaxRates(db.client)).toEqual([]);
  });

  it('a Backup made after 0.2.0-dev but without tax_rates restores with an empty list', async () => {
    const source = await openReadyDatabase();
    const snapshot = await buildBackupSnapshot(source.client, { exportedAt: 1_700_000_000_000 });
    const { tax_rates: omitted, ...data } = snapshot.data;
    expect(omitted).toEqual([]);
    const rawText = JSON.stringify({
      ...snapshot,
      data,
      checksum: await computeBackupChecksum(data),
    });
    expect(rawText).not.toContain('tax_rates');
    const db = await openReadyDatabase();
    await db.tracker.write(
      saveKeys.taxRate('z' as TaxRateId),
      createTaxRateStatements(rate('z'), utcMillis(5)),
    );
    expect((await restoreBackupSnapshot(db, { rawText })).ok).toBe(true);
    expect(await listTaxRates(db.client)).toEqual([]);
  });
});
