import { type CivilDate, type MinorUnits, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import { loanRow } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import {
  byHand,
  financedLoan,
  fromRate,
  openSaveApp,
  RATE,
  STUDIO,
} from './store-financed-save-setup';

/** The Loan says 1,150.00; its start was deleted, so the "Borrow more" row of 500.00 is first. */
async function borrowMoreIsFirst() {
  const app = await openSaveApp();
  await app.create(financedLoan());
  await app.write([
    ...entrySeed([
      loanRow('more', financedLoan().id, 'loan-principal', 50000, {
        bookId: STUDIO,
        occurredOn: '2026-03-01' as CivilDate,
        direction: 'inflow',
        createdAt: utcMillis(9000),
      }),
    ]),
    { sql: `DELETE FROM entries WHERE kind = 'loan-principal' AND id <> 'more'` },
  ]);
  const save = (tax: ReturnType<typeof byHand> | undefined, name = financedLoan().name) =>
    // The form shows and sends the row's amount.
    app.save(
      financedLoan({ name, principal: 50000 as MinorUnits }),
      tax,
      '2026-03-01' as CivilDate,
    );
  return { app, save };
}

describe('the amount the tax of a Loan edit is taken from is the start row’s (#710)', () => {
  it('refuses a tax above the row, though it is below the Principal', async () => {
    const { app, save } = await borrowMoreIsFirst();
    const result = await save(byHand(50001));
    expect(result).toEqual({ kind: 'refused', refusal: { reason: 'tax-exceeds-amount' } });
    expect(await app.start()).toMatchObject({ amount: 50000, tax_amount: null });
  });

  it('leaves the row and its tax through a rename', async () => {
    const { app, save } = await borrowMoreIsFirst();
    await save(fromRate(6522));
    expect(await save(undefined, 'Till')).toEqual({ kind: 'saved' });
    expect(await app.start()).toMatchObject({ amount: 50000, tax_amount: 6522, tax_rate: RATE });
  });

  it('leaves the tax of a row whose amount differs from the Loan through a rename', async () => {
    const app = await openSaveApp();
    await app.create(financedLoan(), fromRate());
    // As a changed Backup can leave it.
    await app.client.transaction([{ sql: 'UPDATE entries SET amount = 20000, tax_amount = 2609' }]);
    await app.save(financedLoan({ name: 'Till', principal: 20000 as MinorUnits }));
    expect(await app.start()).toMatchObject({ amount: 20000, tax_amount: 2609 });
  });

  it('refuses a new Principal, so the tax is not worked out again', async () => {
    const { app, save } = await borrowMoreIsFirst();
    await save(fromRate(6522));
    const result = await app.save(
      financedLoan({ principal: 230000 as MinorUnits }),
      undefined,
      '2026-03-01' as CivilDate,
    );
    expect(result).toEqual({ kind: 'refused', refusal: { reason: 'start-row-gone' } });
    expect(await app.start()).toMatchObject({ amount: 50000, tax_amount: 6522 });
  });
});
