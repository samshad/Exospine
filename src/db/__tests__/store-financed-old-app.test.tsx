import { type MinorUnits, validateBackupEnvelope } from '@/domain';
import { describe, expect, it } from 'vitest';

import { listLoans } from '../repositories/loans-repository';
import { MIGRATIONS } from '../schema/migrations';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { blockOf } from './financed-tax-setup';
import { byHand, financedLoan, fromRate, openSaveApp } from './store-financed-save-setup';
import { ledgerTotals } from './tax-gap-setup';

/** The live app lowers a Principal and leaves the tax: amount 100.00, tax 150.00 (15%). */
async function leftByLiveApp() {
  const app = await openSaveApp();
  await app.create(financedLoan(), fromRate());
  await app.client.transaction([
    { sql: 'UPDATE entries SET amount = 10000' },
    { sql: 'UPDATE loans SET principal = 10000' },
  ]);
  return app;
}

const LOW = financedLoan({ principal: 10000 as MinorUnits });

describe('a start row with tax above its amount, from the live app (#710)', () => {
  it('lets the Loan open and the lists and the Tax Report load', async () => {
    const app = await leftByLiveApp();
    expect(await app.loanNow()).toMatchObject({ principal: 10000 });
    expect(await listLoans(app.client, { kind: 'all' })).toHaveLength(1);
    // A known limit: the stored tax is counted as it is.
    expect((await blockOf(app.client))?.figures.taxPaid).toBe(15000);
    expect((await ledgerTotals(app.client)).preTax?.expense).toBe(-15000);
  });

  it('saves a rename that sends no tax', async () => {
    const app = await leftByLiveApp();
    await app.save({ ...LOW, name: 'Renamed' });
    expect(await app.loanNow()).toMatchObject({ name: 'Renamed' });
    expect(await app.start()).toMatchObject({ amount: 10000, tax_amount: 15000 });
  });

  it('works the tax out again for a new Principal', async () => {
    const app = await leftByLiveApp();
    await app.save({ ...LOW, principal: 20000 as MinorUnits });
    expect(await app.start()).toMatchObject({ amount: 20000, tax_amount: 2609 });
  });

  it('stores a tax that is put right', async () => {
    const app = await leftByLiveApp();
    await app.save(LOW, byHand(1300));
    expect(await app.start()).toMatchObject({ tax_amount: 1300, tax_is_manual: 1 });
  });

  it('does not make a Backup that the Restore refuses', async () => {
    const app = await leftByLiveApp();
    const file = JSON.stringify(await buildBackupSnapshot(app.client, { exportedAt: 1 }));
    await app.client.transaction([{ sql: 'UPDATE entries SET tax_amount = NULL' }]);
    const restored = await restoreBackupSnapshot(app.database, { rawText: file });
    expect(restored.ok).toBe(true);
    expect(await app.start()).toMatchObject({ amount: 10000, tax_amount: 15000 });
  });
});

describe('the release v0.1.67 and a new Backup (#710)', () => {
  it('refuses it as made by a newer version', async () => {
    const app = await openSaveApp();
    await app.create(financedLoan(), fromRate());
    const snapshot = await buildBackupSnapshot(app.client, { exportedAt: 1 });
    // v0.1.67 knows the migrations up to 0440; its envelope check is the one of today.
    const known = MIGRATIONS.map((m) => m.id).filter((id) => id < '0441');
    const read = validateBackupEnvelope(snapshot, { knownMigrationIds: known });
    expect(read).toMatchObject({
      ok: false,
      error: { message: 'backup was created by a newer version of Exospine' },
    });
  });
});
