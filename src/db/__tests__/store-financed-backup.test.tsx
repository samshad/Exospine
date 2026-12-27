import { describe, expect, it } from 'vitest';

import { buildBackupSnapshot, computeBackupChecksum } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { blockOf } from './financed-tax-setup';
import { financedLoan, fromRate, openSaveApp } from './store-financed-save-setup';
import { ledgerTotals } from './tax-gap-setup';

type Row = Record<string, unknown>;

/**
 * A Backup of a Loan with 150.00 of tax on its start row, written over by hand: a later
 * "Borrow more" row of the same Loan with 30.00 of tax. It is then restored.
 */
async function restored() {
  const app = await openSaveApp();
  await app.create(financedLoan(), fromRate());
  const file = JSON.parse(
    JSON.stringify(await buildBackupSnapshot(app.client, { exportedAt: 1 })),
  ) as { checksum: string; data: { entries: Row[] } };
  const start = file.data.entries.find((row) => row.kind === 'loan-principal');
  if (start === undefined) throw new Error('no start row in the file');
  file.data.entries.push({
    ...start,
    id: 'more',
    occurred_on: '2026-03-01',
    amount: 23000,
    tax_amount: 3000,
  });
  // Signed again, or the Restore refuses the file as damaged.
  file.checksum = await computeBackupChecksum(file.data);
  await app.client.transaction([{ sql: 'DELETE FROM entries' }]);
  const result = await restoreBackupSnapshot(app.database, { rawText: JSON.stringify(file) });
  return { app, result };
}

describe('tax on another Loan row in a Backup made by hand (#710)', () => {
  it('is restored as written and is not counted', async () => {
    const { app, result } = await restored();
    expect(result).toMatchObject({ ok: true });
    expect(await app.client.query(`SELECT tax_amount FROM entries WHERE id = 'more'`)).toEqual([
      { tax_amount: 3000 },
    ]);
    expect((await blockOf(app.client))?.figures.taxPaid).toBe(15000);
    expect((await ledgerTotals(app.client)).preTax?.expense).toBe(-15000);
  });
});
