import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { describe, expect, it } from 'vitest';

import { byHand, financedLoan, fromRate, openSaveApp } from './store-financed-save-setup';

async function created() {
  const app = await openSaveApp();
  await app.create(financedLoan(), fromRate());
  app.disk.writes = 0;
  return app;
}

const rows = (app: Awaited<ReturnType<typeof created>>) =>
  app.client.query(
    `SELECT id, loan_id, kind, status, amount, tax_amount, tax_rate, tax_label, tax_is_manual,
       occurred_on, book_id, account_id FROM entries ORDER BY id`,
  );

const startCount = async (app: Awaited<ReturnType<typeof created>>) =>
  (await app.client.query(`SELECT id FROM entries WHERE kind = 'loan-principal'`)).length;

describe('a save of the tax whose check fails (#710)', () => {
  it('stored the tax, says it could not check, and a second press writes it once', async () => {
    const app = await created();
    app.disk.blind = true;
    await expect(app.save(financedLoan(), byHand(10000))).rejects.toThrow(UncheckedSaveError);
    app.disk.unreadable = false;
    expect(await app.start()).toMatchObject({ tax_amount: 10000, tax_is_manual: 1 });
    expect(app.tracker.getState().unsavedCount).toBe(0);
    expect(app.disk.writes).toBe(1);

    // The second press sends a batch again: it sets the same values, so no row but the stamp moves.
    const before = await rows(app);
    await app.save(financedLoan(), byHand(10000));
    expect(await rows(app)).toEqual(before);
  });

  it('did not store the tax when the write was held back, and does not write it later', async () => {
    const app = await created();
    app.disk.first = [
      { sql: 'UPDATE loans SET sort_order = 5, updated_at = updated_at + 1000', params: [] },
    ];
    app.disk.blind = true;
    await expect(app.save(financedLoan(), byHand(10000))).rejects.toThrow(UncheckedSaveError);
    app.disk.unreadable = false;
    expect(await app.start()).toMatchObject({ tax_amount: 15000 });
    await app.tracker.flush();
    expect(await app.start()).toMatchObject({ tax_amount: 15000 });

    await app.save(financedLoan(), byHand(10000));
    expect(await app.start()).toMatchObject({ tax_amount: 10000 });
    expect(await startCount(app)).toBe(1);
  });
});
