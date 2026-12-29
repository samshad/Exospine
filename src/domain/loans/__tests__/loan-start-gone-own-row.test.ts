/** #700: a Loan's own start entry is not a later one just because its amount differs. */
import { describe, expect, it } from 'vitest';

import type { Loan } from '../..';
import { checkLoanEdit, startRowGone } from '../loan-edit-check';
import { day, m } from './loan-fixtures';
import { BOTH_MODES, goneRead, JANUARY_10, lists, wishFor } from './loan-start-gone-fixtures';

describe('startRowGone and the row made with the Loan', () => {
  it('does not hold for that row with another amount', () => {
    expect(startRowGone(m(130000), { amount: m(115000), madeWithLoan: true })).toBe(false);
  });

  it('holds for a row of another amount that was not made with the Loan', () => {
    expect(startRowGone(m(130000), { amount: m(20000), madeWithLoan: false })).toBe(true);
  });

  it('holds when it is left out', () => {
    expect(startRowGone(m(130000), { amount: m(20000) })).toBe(true);
  });

  it('does not hold with the same amount either way', () => {
    expect(startRowGone(m(115000), { amount: m(115000), madeWithLoan: false })).toBe(false);
    expect(startRowGone(m(115000), null)).toBe(false);
  });
});

describe.each(BOTH_MODES)('checkLoanEdit, amounts that differ, %s', (_, make) => {
  const first = make({ principal: m(115000) });
  const check = (madeWithLoan: boolean | undefined, over: Partial<Loan>, on = JANUARY_10) => {
    const startRow = {
      amount: m(115000),
      occurredOn: JANUARY_10,
      accountId: first.accountId,
      ...(madeWithLoan !== undefined && { madeWithLoan }),
    };
    const read = goneRead(first, {}, { startRow, storedPrincipal: m(130000) });
    return checkLoanEdit(wishFor(first, over, on), read, lists());
  };

  it('passes a new amount and a new date on the row made with the Loan', () => {
    expect(check(true, { principal: m(140000) })).toMatchObject({
      ok: true,
      value: { principal: 140000 },
    });
    expect(check(true, {}, day('2026-01-12'))).toMatchObject({
      ok: true,
      value: { principal: 115000 },
    });
  });

  it('refuses both when the row was not made with the Loan', () => {
    const refused = { ok: false, error: { reason: 'start-row-gone' } };
    expect(check(undefined, { principal: m(140000) })).toEqual(refused);
    expect(check(false, {}, day('2026-01-12'))).toEqual(refused);
  });
});
