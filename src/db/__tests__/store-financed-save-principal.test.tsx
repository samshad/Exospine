import type { MinorUnits } from '@/domain';
import { describe, expect, it } from 'vitest';

import { byHand, financedLoan, fromRate, openSaveApp, RATE } from './store-financed-save-setup';

const amount = (cents: number) => financedLoan({ principal: cents as MinorUnits });

async function created(tax: ReturnType<typeof byHand>) {
  const app = await openSaveApp();
  await app.create(financedLoan(), tax);
  return app;
}

describe('the tax when the Principal of a store-financed Loan changes (#710)', () => {
  it('works tax from a rate out again, when the form passes no tax', async () => {
    const app = await created(fromRate());
    await app.save(amount(230000));
    expect(await app.start()).toMatchObject({
      amount: 230000,
      tax_amount: 30000,
      tax_rate: RATE,
      tax_label: 'HST',
      tax_is_manual: 0,
    });
  });

  it('keeps Hand-entered Tax', async () => {
    const app = await created(byHand());
    await app.save(amount(230000));
    expect(await app.start()).toMatchObject({
      amount: 230000,
      tax_amount: 15000,
      tax_is_manual: 1,
    });
  });

  it('keeps Hand-entered Tax that is as large as the new amount', async () => {
    const app = await created(byHand());
    await app.save(amount(15000));
    expect(await app.start()).toMatchObject({ amount: 15000, tax_amount: 15000 });
  });

  it('refuses a lower Principal that leaves the tax above the amount, and stores nothing', async () => {
    const app = await created(byHand());
    const before = await app.start();
    const result = await app.save(amount(14999));
    expect(result).toEqual({ kind: 'refused', refusal: { reason: 'tax-exceeds-amount' } });
    expect(await app.start()).toEqual(before);
    expect((await app.loanNow()).principal).toBe(115000);
  });

  it('refuses a tax that is given above the amount', async () => {
    const app = await created(byHand());
    const result = await app.save(financedLoan(), byHand(115001));
    expect(result).toEqual({ kind: 'refused', refusal: { reason: 'tax-exceeds-amount' } });
    expect(await app.start()).toMatchObject({ tax_amount: 15000 });
  });

  it('takes the tax given with the new amount', async () => {
    const app = await created(fromRate());
    await app.save(amount(230000), byHand(20000));
    expect(await app.start()).toMatchObject({
      amount: 230000,
      tax_amount: 20000,
      tax_rate: null,
      tax_is_manual: 1,
    });
  });

  it('clears the tax when the form says none', async () => {
    const app = await created(byHand());
    await app.save(financedLoan(), {
      taxRateId: null,
      taxLabel: null,
      taxRate: null,
      taxAmount: null,
      taxIsManual: false,
    });
    expect(await app.start()).toMatchObject({ tax_amount: null, tax_is_manual: 0 });
  });
});
