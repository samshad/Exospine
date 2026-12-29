/** Which Principal rows make a Loan's start count as gone (#700). */
import type { CivilDate } from '@/domain';
import { describe, expect, it } from 'vitest';

import { amountOf, borrowedMore, MARCH_1, openGoneApp, REFUSED } from './loan-start-gone-setup';
import { financedLoan } from './store-financed-save-setup';

const APRIL_1 = '2026-04-01' as CivilDate;
const JANUARY_5 = '2026-01-05' as CivilDate;

describe('a later entry of the same amount as the Loan, with the start deleted', () => {
  it('takes a new amount as before', async () => {
    const app = await openGoneApp(financedLoan(), [borrowedMore('more', 115000)]);
    await app.deleteStart();
    const changed = financedLoan({ principal: amountOf(120000) });
    expect(await app.save(changed, undefined, MARCH_1, 'more')).toEqual({ kind: 'saved' });
    expect((await app.loanNow()).principal).toBe(120000);
    expect(await app.rows()).toEqual([{ id: 'more', amount: 120000, occurred_on: MARCH_1 }]);
  });
});

describe('two later entries, with the start deleted', () => {
  it('compares only the first of them, so a new amount is refused', async () => {
    const app = await openGoneApp(financedLoan(), [
      borrowedMore('more', 20000),
      borrowedMore('again', 115000, APRIL_1, 1),
    ]);
    await app.deleteStart();
    const before = await app.stored();
    const changed = financedLoan({ principal: amountOf(25000) });
    expect(await app.save(changed, undefined, MARCH_1, 'more')).toEqual(REFUSED);
    expect(await app.stored()).toEqual(before);
  });
});

describe('a later entry dated before the start entry, both stored', () => {
  const open = () => openGoneApp(financedLoan(), [borrowedMore('more', 20000, JANUARY_5)]);
  const sent = (cents: number, name = 'Equipment') =>
    financedLoan({ name, principal: amountOf(cents) });

  it('refuses a new amount and writes nothing', async () => {
    const app = await open();
    const before = await app.stored();
    expect(await app.save(sent(25000), undefined, JANUARY_5, 'more')).toEqual(REFUSED);
    expect(await app.stored()).toEqual(before);
  });

  it('saves a rename and leaves both rows and the amount of the Loan', async () => {
    const app = await open();
    const rows = await app.rows();
    expect(await app.save(sent(20000, 'Till'), undefined, JANUARY_5, 'more')).toEqual({
      kind: 'saved',
    });
    expect(await app.loanNow()).toMatchObject({ name: 'Till', principal: 115000 });
    expect(await app.rows()).toEqual(rows);
  });
});
