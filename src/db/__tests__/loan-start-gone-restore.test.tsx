/** The deleted start entry restored after an edit of the Loan (#700). */
import { describe, expect, it } from 'vitest';

import { amountOf, MARCH_1, openGoneApp } from './loan-start-gone-setup';
import { financedLoan, START } from './store-financed-save-setup';

describe('the start entry restored after a rename made without it', () => {
  it('comes back, and a new amount then goes on it and on the Loan', async () => {
    const app = await openGoneApp();
    await app.deleteStart();
    const renamed = financedLoan({ name: 'Till', principal: amountOf(20000) });
    expect(await app.save(renamed, undefined, MARCH_1, 'more')).toEqual({ kind: 'saved' });

    expect(await app.restoreStart()).toEqual({ kind: 'restored' });
    expect(await app.rows()).toEqual([
      { id: app.startId, amount: 115000, occurred_on: START },
      { id: 'more', amount: 20000, occurred_on: MARCH_1 },
    ]);

    const changed = financedLoan({ name: 'Till', principal: amountOf(120000) });
    expect(await app.save(changed, undefined, START, app.startId)).toEqual({ kind: 'saved' });
    expect((await app.loanNow()).principal).toBe(120000);
    expect(await app.rows()).toEqual([
      { id: app.startId, amount: 120000, occurred_on: START },
      { id: 'more', amount: 20000, occurred_on: MARCH_1 },
    ]);
  });
});
