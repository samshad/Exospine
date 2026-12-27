// @vitest-environment node
import { utcMillis } from '@/domain';
import { expect, it } from 'vitest';

import {
  listCustomCurrencies,
  upsertCustomCurrencyStatement,
} from '../repositories/custom-currency-repository';
import { deleteCustomCurrencyStatements } from '../repositories/custom-currency-delete';
import { saveKeys } from '../save/save-keys';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { markerRows, openBinDatabase } from '../testing/bin-fixture';
import { XYZ } from '../testing/currency-fixture';

it('a Delete Marker of a Custom Currency goes through a Backup and a Restore unchanged', async () => {
  const db = await openBinDatabase();
  const markers = () =>
    db.client.query("SELECT * FROM delete_markers WHERE table_name = 'custom_currencies'");
  await db.tracker.write(saveKeys.backupRestore, [
    {
      sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
        VALUES ('custom-currency:custom_currencies:cc-1', 'custom_currencies', 'cc-1', 200, 200, 200)`,
    },
  ]);
  const before = await markers();
  expect(before).toHaveLength(1);
  const snapshot = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });

  await db.tracker.write(saveKeys.backupRestore, [{ sql: 'DELETE FROM delete_markers' }]);
  expect(await markers()).toEqual([]);
  const result = await restoreBackupSnapshot(db, { rawText: JSON.stringify(snapshot) });
  expect(result.ok).toBe(true);
  expect(await markers()).toEqual(before);
});

it('a Restore of an older Backup brings back a Custom Currency deleted since', async () => {
  const db = await openBinDatabase();
  const codes = async () =>
    (await listCustomCurrencies(db.client)).map((currency) => currency.code);
  await db.tracker.write(saveKeys.backupRestore, [
    upsertCustomCurrencyStatement(
      { id: 'cc-1', code: XYZ, name: 'Coin', symbol: 'X', exponent: 0 },
      utcMillis(100),
    ),
  ]);
  const snapshot = await buildBackupSnapshot(db.client, { exportedAt: 1_700_000_000_000 });
  await db.tracker.write(
    saveKeys.backupRestore,
    deleteCustomCurrencyStatements('cc-1', utcMillis(200)),
  );
  expect(await codes()).toEqual([]);
  expect(await markerRows(db, 'custom_currencies')).toHaveLength(1);

  const result = await restoreBackupSnapshot(db, { rawText: JSON.stringify(snapshot) });
  expect(result.ok).toBe(true);
  expect(await codes()).toEqual([XYZ]);
  expect(await markerRows(db, 'custom_currencies')).toEqual([]);
});
