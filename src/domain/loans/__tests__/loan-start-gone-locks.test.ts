/** #700: the gone start beside the other locks, and the edits that are not gone. */
import { describe, expect, it } from 'vitest';

import type { Loan } from '../..';
import { checkLoanEdit, type LoanEditRead } from '../loan-edit-check';
import { day, EUR, m } from './loan-fixtures';
import {
  acc,
  fromAccount,
  goneRead,
  JANUARY_10,
  lists,
  MARCH_1,
  storeFinanced,
  wishFor,
} from './loan-start-gone-fixtures';

const refusal = (reason: string) => ({ ok: false, error: { reason } });

describe('the start row gone and its Account closed', () => {
  const first = fromAccount();
  const check = (over: Partial<Loan>, startOn = MARCH_1) =>
    checkLoanEdit(wishFor(first, over, startOn), goneRead(first), lists(acc.id));

  it('refuses a new amount as start-row-gone', () => {
    expect(check({ principal: m(25000) })).toEqual(refusal('start-row-gone'));
  });

  it('refuses a new date as start-row-gone', () => {
    expect(check({}, JANUARY_10)).toEqual(refusal('start-row-gone'));
  });

  it('refuses a new side alone as account-closed', () => {
    expect(check({ direction: 'borrowed' })).toEqual(refusal('account-closed'));
  });

  it('refuses a new currency alone as account-closed', () => {
    // EUR has the decimals of USD: the amount is the same number.
    expect(check({ currency: EUR, accountId: null })).toEqual(refusal('account-closed'));
  });

  it('still passes a rename', () => {
    expect(check({ name: 'Car' })).toMatchObject({ ok: true, value: { principal: 20000 } });
  });
});

describe('the start row gone on a Loan that has a payment', () => {
  it('refuses a new side as start-locked', () => {
    const first = fromAccount();
    const now = goneRead(first, { paid: 10000, paymentsMade: 1, otherRows: 1 });
    expect(checkLoanEdit(wishFor(first, { direction: 'borrowed' }), now, lists())).toEqual(
      refusal('start-locked'),
    );
  });
});

describe('a Loan whose start row is there', () => {
  const first = fromAccount({ principal: m(115000) });
  const own = (rest: Partial<LoanEditRead> = {}) => goneRead(first, {}, rest);
  const typed = wishFor(first, { principal: m(120000) }, JANUARY_10);

  it.each<[string, Partial<Loan>, typeof MARCH_1]>([
    ['amount', { principal: m(120000) }, MARCH_1],
    ['Start date', {}, JANUARY_10],
    ['amount and Start date', { principal: m(120000) }, JANUARY_10],
  ])('takes a new %s', (_name, over, on) => {
    expect(checkLoanEdit(wishFor(first, over, on), own(), lists())).toMatchObject({
      ok: true,
      value: { principal: over.principal ?? 115000 },
    });
  });

  it('takes a new amount when the read leaves out the stored Principal', () => {
    const now = { ...own() } as { -readonly [K in keyof LoanEditRead]: LoanEditRead[K] };
    delete now.storedPrincipal;
    expect(checkLoanEdit(typed, now, lists())).toMatchObject({
      ok: true,
      value: { principal: 120000 },
    });
  });

  it('takes a new amount and date when there is no Principal row', () => {
    expect(checkLoanEdit(typed, own({ startRow: null }), lists())).toMatchObject({
      ok: true,
      value: { principal: 120000 },
    });
  });
});

describe('the amount paid back against the amount that can’t change', () => {
  /** 500.00 paid back. */
  const paid = { paid: 50000, paymentsMade: 1, otherRows: 1 };

  it('lets a rename through when only the 200.00 row is left', () => {
    const first = storeFinanced();
    const checked = checkLoanEdit(wishFor(first, { name: 'Till' }), goneRead(first, paid), lists());
    expect(checked).toMatchObject({ ok: true, value: { name: 'Till', principal: 20000 } });
  });

  it('still refuses an amount below what was paid while the start row is there', () => {
    const first = storeFinanced({ principal: m(100000) });
    const now = goneRead(first, paid, { storedPrincipal: m(100000) });
    const wish = wishFor(first, { principal: m(20000) }, day('2026-03-01'));
    expect(checkLoanEdit(wish, now, lists())).toEqual({
      ok: false,
      error: { reason: 'invalid', problems: ['amount-below-settled'] },
    });
  });
});
