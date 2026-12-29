/** The single Restore of a deleted start row when a "Borrow more" row is the start now (#710). */
import { type CivilDate, type MinorUnits, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import { loanRow } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { forceTax } from './financed-tax-setup';
import { openRestoreApp } from './store-financed-restore-setup';
import { financedLoan, inCurrency, STUDIO } from './store-financed-save-setup';

const LATER = '2026-02-01' as CivilDate;
const more = entrySeed([
  loanRow('more', financedLoan().id, 'loan-principal', 20000, {
    occurredOn: LATER,
    bookId: STUDIO,
    direction: 'inflow',
    accountId: null,
    createdAt: utcMillis(9_000_000_000_000),
  }),
]);

/** The start row is deleted and "Borrow more" of 200.00 is the start. */
async function startDeleted() {
  const app = await openRestoreApp();
  await app.write(more);
  await app.remove(app.startId);
  return app;
}

async function expectRefused(app: Awaited<ReturnType<typeof startDeleted>>, reason: unknown) {
  const before = await app.stored();
  expect(await app.restoreItem()).toMatchObject({
    kind: 'refused',
    check: { kind: 'loan-refused', reason },
  });
  expect(await app.stored()).toEqual(before);
}

/** The Loan form's save of another amount is refused and nothing is written. */
async function expectNotSaved(app: Awaited<ReturnType<typeof startDeleted>>, amount: number) {
  const before = await app.stored();
  const loan = financedLoan({ principal: amount as MinorUnits });
  expect(await app.save(loan, undefined, LATER)).toEqual({
    kind: 'refused',
    refusal: { reason: 'start-row-gone' },
  });
  expect(await app.stored()).toEqual(before);
  expect((await app.loanNow()).principal).toBe(115000);
}

describe('A start row that is not the start of its Loan any more', () => {
  it('stays away once the Loan is in another currency', async () => {
    const app = await startDeleted();
    // The form shows and sends the amount of the row that is first now.
    const shown = { ...inCurrency('USD'), principal: 20000 as MinorUnits };
    await app.save(shown, undefined, LATER);
    expect((await app.loanNow()).currency).toBe('USD');
    await expectRefused(app, { kind: 'other-currency' });
  });

  it('stays away while the start now has tax of its own', async () => {
    const app = await startDeleted();
    await app.write([forceTax('more', 2000)]);
    await expectRefused(app, 'before-start');
  });

  it('is not given another Principal by the Loan form', async () => {
    const app = await startDeleted();
    await expectNotSaved(app, 120000);
  });

  it('is not given another Principal and then the old one again', async () => {
    const app = await startDeleted();
    await expectNotSaved(app, 120000);
    await expectNotSaved(app, 115000);
  });

  it('stays away when the start gets the amount of the Principal just before the write', async () => {
    const app = await startDeleted();
    app.disk.first = [
      {
        sql: `UPDATE entries SET amount = 115000, updated_at = updated_at + 1 WHERE id = 'more'`,
        params: [],
      },
    ];
    expect(await app.restoreItem()).toMatchObject({
      kind: 'refused',
      check: { kind: 'loan-refused', reason: 'before-start' },
    });
    expect((await app.stored()).entries.map(({ id }) => id)).not.toContain(app.startId);
    expect(await app.bin()).toHaveLength(1);
  });
});
