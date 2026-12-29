/** #700: while the start row is gone, the Loan amount and the Start date can't change. */
import { describe, expect, it } from 'vitest';

import { NO_TAX_FIELDS, type CategoryId, type Loan } from '../..';
import { checkLoanEdit, startRowGone } from '../loan-edit-check';
import { day, m, waiting } from './loan-fixtures';
import {
  BOTH_MODES,
  goneRead,
  JANUARY_10,
  lists,
  MARCH_1,
  storeFinanced,
  STUDIO,
  wishFor,
} from './loan-start-gone-fixtures';

const refused = { ok: false, error: { reason: 'start-row-gone' } };

describe('startRowGone', () => {
  it('does not hold with no first Principal row', () => {
    expect(startRowGone(m(115000), null)).toBe(false);
  });

  it('does not hold while the first row has the amount of the Loan', () => {
    expect(startRowGone(m(115000), { amount: m(115000) })).toBe(false);
  });

  it('holds when the first row has another amount', () => {
    expect(startRowGone(m(115000), { amount: m(20000) })).toBe(true);
  });
});

describe.each(BOTH_MODES)('checkLoanEdit while the start row is gone, %s', (_, make) => {
  const first = make();
  const check = (over: Partial<Loan>, startOn = MARCH_1) =>
    checkLoanEdit(wishFor(first, over, startOn), goneRead(first), lists());

  it('refuses a new amount', () => {
    expect(check({ principal: m(25000) })).toEqual(refused);
  });

  it('refuses the amount the Loan has stored, typed over the one shown', () => {
    expect(check({ principal: m(115000) })).toEqual(refused);
  });

  it('refuses a new Start date', () => {
    expect(check({}, day('2026-03-02'))).toEqual(refused);
    expect(check({}, JANUARY_10)).toEqual(refused);
  });

  it('refuses a new amount and date together', () => {
    expect(check({ principal: m(25000) }, JANUARY_10)).toEqual(refused);
  });

  it('passes a rename and keeps the first row’s amount on March 1', () => {
    expect(check({ name: 'Till' })).toMatchObject({
      ok: true,
      value: { name: 'Till', principal: 20000 },
    });
  });

  it.each<[string, Partial<Loan>]>([
    ['Book', { bookId: STUDIO }],
    ['note', { note: 'Gear' }],
  ])('passes a changed %s', (_name, over) => {
    expect(check(over)).toMatchObject({ ok: true, value: { principal: 20000, ...over } });
  });

  it('passes a new count of Installments', () => {
    const plan = make({
      planKind: 'installments',
      installmentCount: 4,
      intervalCount: 1,
      intervalUnit: 'monthly',
      firstDueDate: day('2026-04-01'),
      monthlyPayment: m(5000),
    });
    const rows = ['04', '05', '06', '07'].map((month, i) =>
      waiting(`i${String(i)}`, `2026-${month}-01`, 5000),
    );
    const wish = wishFor(plan, { installmentCount: 2 });
    expect(checkLoanEdit(wish, goneRead(plan, {}, { waiting: rows }), lists())).toMatchObject({
      ok: true,
      value: { installmentCount: 2, principal: 20000 },
    });
  });
});

describe('a store-financed Loan while the start row is gone', () => {
  it('takes a changed counted Category', () => {
    const first = storeFinanced();
    const wish = wishFor(first, { countedCategoryId: 'rent' as CategoryId });
    expect(checkLoanEdit(wish, goneRead(first), lists())).toMatchObject({
      ok: true,
      value: { countedCategoryId: 'rent', principal: 20000 },
    });
  });

  it('takes a typed tax', () => {
    const first = storeFinanced();
    const tax = { ...NO_TAX_FIELDS, taxAmount: m(2000), taxIsManual: true };
    const wish = { ...wishFor(first), tax };
    expect(checkLoanEdit(wish, goneRead(first), lists())).toMatchObject({
      ok: true,
      value: { principal: 20000 },
    });
  });
});
