import { type CategoryId, DEFAULT_ACCOUNT_ID, HOME_BOOK_ID, type Loan, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import { setTaxEnabledStatement } from '../repositories/settings-repository';
import { BAKERY, byHand, financedLoan, fromRate, openSaveApp } from './store-financed-save-setup';

const NO_TAX = { tax_amount: null, tax_rate: null, tax_label: null, tax_is_manual: 0 };
const KEPT = { tax_amount: 15000, tax_label: 'HST', tax_is_manual: 0 };

/** What can no longer carry tax: each a change of the financed Loan. */
const AWAY: [string, Partial<Loan>][] = [
  ['Lent', { direction: 'lent' }],
  ['an Account', { startMode: 'account', accountId: DEFAULT_ACCOUNT_ID, countedCategoryId: null }],
  ['Home', { bookId: HOME_BOOK_ID, countedCategoryId: 'cat-groceries' as CategoryId }],
];

async function created() {
  const app = await openSaveApp();
  await app.create(financedLoan(), fromRate());
  return app;
}

describe('the tax when a store-financed Loan changes (#710)', () => {
  it.each(AWAY)('goes in the same save when the Loan changes to %s', async (_, change) => {
    const app = await created();
    const result = await app.save(financedLoan(change));
    expect(result).toEqual({ kind: 'saved' });
    expect(await app.start()).toMatchObject(NO_TAX);
  });

  it.each(AWAY)('does not come back by itself after %s and back', async (_, change) => {
    const app = await created();
    await app.save(financedLoan(change));
    await app.save(financedLoan());
    expect(await app.start()).toMatchObject(NO_TAX);
  });

  it('moves along to another Business Book', async () => {
    const app = await created();
    await app.save(financedLoan({ bookId: BAKERY }));
    expect(await app.start()).toMatchObject({ ...KEPT, book_id: BAKERY });
  });

  it('stays through an edit of something else, with the form as it is now', async () => {
    const app = await created();
    await app.save(financedLoan({ name: 'Till' }));
    expect(await app.start()).toMatchObject(KEPT);
  });

  it('stays through such an edit while Tax is off', async () => {
    const app = await created();
    await app.write([setTaxEnabledStatement(false, utcMillis(6000))]);
    await app.save(financedLoan({ name: 'Till' }));
    expect(await app.start()).toMatchObject(KEPT);
    await app.save(financedLoan({ name: 'Till' }), undefined, '2026-01-12' as never);
    expect(await app.start()).toMatchObject({ ...KEPT, occurred_on: '2026-01-12' });
  });

  it('is written on a saved Loan that had none', async () => {
    const app = await openSaveApp();
    await app.create(financedLoan());
    await app.save(financedLoan(), byHand());
    expect(await app.start()).toMatchObject({ tax_amount: 15000, tax_is_manual: 1 });
  });
});
