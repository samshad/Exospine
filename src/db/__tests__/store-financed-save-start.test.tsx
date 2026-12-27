import { type CivilDate, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import { loanRow } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { byHand, financedLoan, openSaveApp, START } from './store-financed-save-setup';

const MARCH_1 = '2026-03-01' as CivilDate;
const MARCH_2 = '2026-03-02' as CivilDate;

/** "Borrow more" on 1 March, made after the start row. */
const borrowedMore = entrySeed([
  loanRow('more', financedLoan().id, 'loan-principal', 20000, {
    occurredOn: MARCH_1,
    direction: 'inflow',
    createdAt: utcMillis(9_000_000_000_000),
  }),
]);

const refused = {
  kind: 'refused',
  refusal: { reason: 'invalid', problems: ['start-after-more'] },
};

describe('the Start date and a later "Borrow more" row (#710)', () => {
  it.each([
    ['with tax', byHand(), 15000],
    ['without tax', undefined, null],
  ])('refuses a Start date after it, %s, and stores nothing', async (_, tax, stored) => {
    const app = await openSaveApp();
    await app.create(financedLoan(), tax);
    await app.write(borrowedMore);
    const writes = app.disk.writes;
    const result = await app.save(financedLoan(), undefined, MARCH_2);
    expect(result).toEqual(refused);
    expect(app.disk.writes).toBe(writes);
    const start = await app.start();
    expect([start.occurred_on, start.tax_amount]).toEqual([START, stored]);
  });

  it('refuses at the save when the row arrives just before the write', async () => {
    const app = await openSaveApp();
    await app.create(financedLoan(), byHand());
    app.disk.first = borrowedMore;
    const result = await app.save(financedLoan(), undefined, MARCH_2);
    expect(result).toEqual(refused);
    const start = await app.start();
    expect([start.occurred_on, start.tax_amount]).toEqual([START, 15000]);
  });

  it('takes the same day: the start row stays the first one, with its tax', async () => {
    const app = await openSaveApp();
    await app.create(financedLoan(), byHand());
    await app.write(borrowedMore);
    expect(await app.save(financedLoan(), undefined, MARCH_1)).toEqual({ kind: 'saved' });
    const start = await app.start();
    expect([start.occurred_on, start.tax_amount]).toEqual([MARCH_1, 15000]);
  });
});
