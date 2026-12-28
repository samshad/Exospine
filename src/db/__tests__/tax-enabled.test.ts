import { seedSaved } from '@/test/seed-saved';
import { type MinorUnits, type TaxRate, type TaxRateId, utcMillis } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { useSetTaxEnabled, useTaxEnabled } from '../hooks/use-tax-enabled';
import { createEntryStatement } from '../repositories/entries-repository';
import { getTaxEnabled, setTaxEnabledStatement } from '../repositories/settings-repository';
import { createTaxRateStatements } from '../repositories/tax-rates-repository';
import { saveKeys } from '../save/save-keys';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { openBinDatabase } from '../testing/bin-fixture';
import { testEntry } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';

const stamps = { createdAt: utcMillis(3), updatedAt: utcMillis(3) };

const rows = (database: Pick<Awaited<ReturnType<typeof openBinDatabase>>, 'client'>) =>
  database.client.query<{ key: string; value: string }>(
    "SELECT key, value FROM synced_settings WHERE key = 'taxEnabled'",
  );

type TestDatabase = Awaited<ReturnType<typeof openBinDatabase>>;

const put = (database: TestDatabase, value: boolean, at: number) =>
  database.tracker.write(saveKeys.taxEnabled, [setTaxEnabledStatement(value, utcMillis(at))]);

describe('Tax switch setting', () => {
  it('no row reads off', async () => {
    const database = await openBinDatabase();
    expect(await getTaxEnabled(database.client)).toBe(false);
  });

  it('writes on then off into one row keyed taxEnabled and reads each back', async () => {
    const database = await openBinDatabase();
    await put(database, true, 1);
    expect(await getTaxEnabled(database.client)).toBe(true);
    await put(database, false, 2);
    expect(await getTaxEnabled(database.client)).toBe(false);
    expect(await rows(database)).toEqual([{ key: 'taxEnabled', value: 'false' }]);
  });

  it('any stored value other than "true" reads off', async () => {
    const database = await openBinDatabase();
    for (const value of ['TRUE', '1', 'yes', '']) {
      await seedSaved(
        database.tracker.write(saveKeys.taxEnabled, [
          {
            sql: `INSERT INTO synced_settings (key, value, updated_at) VALUES ('taxEnabled', ?, 1)
                ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
            params: [value],
          },
        ]),
      );
      expect(await getTaxEnabled(database.client)).toBe(false);
    }
  });

  it('the write touches only its own settings row', async () => {
    const database = await openBinDatabase();
    const before = await database.client.query('SELECT * FROM synced_settings ORDER BY key');
    await put(database, true, 9);
    const after = await database.client.query('SELECT * FROM synced_settings ORDER BY key');
    const known = new Set(before.map((row) => JSON.stringify(row)));
    const added = after.filter((row) => !known.has(JSON.stringify(row)));
    expect(added).toEqual([{ key: 'taxEnabled', value: 'true', updated_at: 9 }]);
    expect(after).toHaveLength(before.length + 1);
  });

  it('turning it on and off keeps every Entry tax value, Tax Rate and the default mark', async () => {
    const database = await openBinDatabase();
    const hst = { id: 'hst' as TaxRateId, name: 'HST', label: 'HST', rate: 14_000 as TaxRate };
    await seedSaved(
      database.tracker.write(
        saveKeys.taxRate(hst.id),
        createTaxRateStatements(
          { ...hst, isDefault: true, isArchived: false, sortOrder: 0, ...stamps },
          utcMillis(3),
        ),
      ),
    );
    const taxed = testEntry({ taxRateId: hst.id, taxLabel: 'HST', taxRate: hst.rate });
    await seedSaved(
      database.tracker.write(saveKeys.entry(taxed.id), [
        createEntryStatement({ ...taxed, taxAmount: 148 as MinorUnits }),
      ]),
    );
    const { synced_settings: _before, ...before } = (await buildBackupSnapshot(database.client))
      .data;
    await put(database, true, 9);
    await put(database, false, 10);
    const { synced_settings: _after, ...after } = (await buildBackupSnapshot(database.client)).data;
    expect(after).toEqual(before);
    expect(after.tax_rates).toEqual([expect.objectContaining({ id: 'hst', is_default: 1 })]);
  });

  it('a Backup holding the switch restores it', async () => {
    const source = await openBinDatabase();
    await put(source, true, 5);
    const rawText = JSON.stringify(await buildBackupSnapshot(source.client));
    const other = await openBinDatabase();
    expect(await getTaxEnabled(other.client)).toBe(false);
    expect((await restoreBackupSnapshot(other, { rawText })).ok).toBe(true);
    expect(await getTaxEnabled(other.client)).toBe(true);
  });

  it('the 0.1 fixture, which has no switch, reads off', async () => {
    const rawText = readFileSync(
      join(__dirname, 'fixtures', 'format-1', '0.1.0', 'backup.json'),
      'utf8',
    );
    const database = await openBinDatabase();
    await put(database, true, 5);
    expect((await restoreBackupSnapshot(database, { rawText })).ok).toBe(true);
    expect(await getTaxEnabled(database.client)).toBe(false);
  });

  it('the write hook saves at once under its own key and refreshes the read hook', async () => {
    const database = await openBinDatabase();
    const { result } = renderHook(() => ({ read: useTaxEnabled(), write: useSetTaxEnabled() }), {
      wrapper: wrapperFor(database),
    });
    await waitFor(() => {
      expect(result.current.read.data).toBe(false);
    });
    await act(() => result.current.write.mutateAsync(true));
    await waitFor(() => {
      expect(result.current.read.data).toBe(true);
    });
    expect(await rows(database)).toEqual([{ key: 'taxEnabled', value: 'true' }]);
    expect(saveKeys.taxEnabled).toBe('setting:taxEnabled');
  });
});
