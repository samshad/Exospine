/** #707 D: the Account is closed while the Loan editor is open. */
import { describe, expect, it, vi } from 'vitest';

import { balanceOf, closeAccount, setDecemberClock } from './helpers/loan-amount-closed-setup';
import {
  AMOUNT,
  FOUR,
  holding,
  openAccountLoan,
  stamps,
  stored,
} from './helpers/loan-amount-save-setup';
import { CHANGED, SAVED } from './helpers/loan-edit-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
setDecemberClock();

const PLANS = [
  ['a Flexible Loan', {}, []],
  ['an Installments Loan', FOUR, [1250000, 1250000, 1250000, 1250000]],
] as const;

describe.each(PLANS)('%s: the Account is closed after the editor opened', (_, plan, waiting) => {
  it('refuses a typed amount with one message and changes nothing', async () => {
    const app = await openAccountLoan(plan);
    await app.type(AMOUNT, '5000');
    const before = await stamps(app);
    await app.meanwhile([closeAccount('acc-bank')]);
    await app.save();
    const said = app.said();
    expect(said).toHaveLength(1);
    expect(said[0]).not.toBe(CHANGED('Car loan'));
    expect(said[0]).toMatch(/Car loan\b.*\baccount is closed\b.*\bamount\b/i);
    expect(await stored(app)).toEqual(holding(5000000, [...waiting]));
    expect(await stamps(app)).toEqual(before);
    expect(await balanceOf(app, 'acc-bank')).toBe(5000000);
  });

  it('still saves a new name', async () => {
    const app = await openAccountLoan(plan);
    await app.type('Loan name', 'Van loan');
    await app.meanwhile([closeAccount('acc-bank')]);
    await app.save();
    await app.closed();
    expect(app.said()).toEqual([SAVED]);
    expect(await app.loan()).toMatchObject({ name: 'Van loan', principal: 5000000 });
    expect(await stored(app)).toEqual(holding(5000000, [...waiting]));
    expect(await balanceOf(app, 'acc-bank')).toBe(5000000);
  });
});
