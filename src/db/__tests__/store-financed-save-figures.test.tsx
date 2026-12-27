import type { MinorUnits } from '@/domain';
import { describe, expect, it } from 'vitest';

import { blockOf } from './financed-tax-setup';
import {
  byHand,
  financedLoan,
  fromRate,
  openSaveApp,
  RATE,
  STUDIO,
} from './store-financed-save-setup';
import { ledgerTotals } from './tax-gap-setup';
import type { DbClient } from '../client/db-client';
import { loanRow } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';

/** Tax paid on the return of 2026 and the cost before tax over the ledger. */
async function figures(client: DbClient, currency: string) {
  const block = await blockOf(client, '2026-01-01', '2026-12-31', currency);
  const { preTax } = await ledgerTotals(client);
  return [block?.figures.taxPaid, preTax?.expense];
}

/** Ten payments that pay the whole Loan; `part` is one tenth of it in minor units. */
const payments = (currency: string, part: number) =>
  Array.from({ length: 10 }, (_, i) =>
    loanRow(`pay-${String(i + 1)}`, financedLoan().id, 'loan-payment', part, {
      bookId: STUDIO,
      categoryId: financedLoan().countedCategoryId,
      currency: currency as never,
      occurredOn: `2026-${String(i + 2).padStart(2, '0')}-10` as never,
    }),
  );

/** A Loan of 1,150.00 (150.00 tax) in a currency with 2, 0 or 3 decimals. */
const CASES = [
  { currency: 'CAD', unit: 100 },
  { currency: 'JPY', unit: 1 },
  { currency: 'KWD', unit: 1000 },
];

describe('a new store-financed Loan saves its tax (#710)', () => {
  it.each(CASES)('by hand, in $currency', async ({ currency, unit }) => {
    const app = await openSaveApp();
    const principal = (1150 * unit) as MinorUnits;
    await app.create(financedLoan({ currency: currency as never, principal }), byHand(150 * unit));

    expect(await app.start()).toMatchObject({
      amount: 1150 * unit,
      tax_amount: 150 * unit,
      tax_rate: null,
      tax_is_manual: 1,
    });
    await app.write(entrySeed(payments(currency, 115 * unit)));
    expect(await figures(app.client, currency)).toEqual([150 * unit, 1000 * unit]);
  });

  it.each(CASES)('worked out from a rate, in $currency', async ({ currency, unit }) => {
    const app = await openSaveApp();
    const principal = (1150 * unit) as MinorUnits;
    await app.create(
      financedLoan({ currency: currency as never, principal }),
      fromRate(150 * unit),
    );

    expect(await app.start()).toMatchObject({
      tax_amount: 150 * unit,
      tax_rate: RATE,
      tax_label: 'HST',
      tax_is_manual: 0,
    });
    await app.write(entrySeed(payments(currency, 115 * unit)));
    expect(await figures(app.client, currency)).toEqual([150 * unit, 1000 * unit]);
  });

  it('writes no tax when none is given', async () => {
    const app = await openSaveApp();
    await app.create(financedLoan());
    expect(await app.start()).toMatchObject({ tax_amount: null, tax_is_manual: 0 });
  });

  it('writes no tax on a Loan that cannot carry it', async () => {
    const app = await openSaveApp();
    await app.create(financedLoan({ direction: 'lent' }), byHand());
    expect(await app.start()).toMatchObject({ tax_amount: null });
  });

  it('refuses tax above the amount and stores nothing', async () => {
    const app = await openSaveApp();
    await expect(app.create(financedLoan(), byHand(115001))).rejects.toThrow();
    expect(await app.client.query('SELECT id FROM loans')).toEqual([]);
    expect(await app.client.query('SELECT id FROM entries')).toEqual([]);
  });
});
