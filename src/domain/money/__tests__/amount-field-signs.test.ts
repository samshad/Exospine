import { describe, expect, it } from 'vitest';

import {
  amountFieldText,
  currencyInfoFor,
  evaluateAmountExpression,
  type CurrencyCode,
  type NumberMarks,
} from '../..';

const MARKS: NumberMarks = { decimal: '.', thousands: ',' };
const USD = currencyInfoFor('USD' as CurrencyCode);

const typed = (text: string) =>
  Array.from(text).reduce((held, key) => amountFieldText(held + key, held, USD, MARKS), '');
const cents = (text: string) => {
  const r = evaluateAmountExpression(text, USD, MARKS);
  return r.ok ? r.value.amount : null;
};

describe('calculator signs in the amount field (plan 5.1 row 10)', () => {
  it.each([
    ['6+2', 800],
    ['6-2', 400],
    ['6\u22122', 400],
    ['6*2', 1200],
    ['6x2', 1200],
    ['6X2', 1200],
    ['6\u00d72', 1200],
    ['6/2', 300],
    ['6\u00f72', 300],
    ['(6+2)*2', 1600],
  ])('keeps and calculates %s', (text, expected) => {
    expect(typed(text)).toBe(text);
    expect(cents(typed(text))).toBe(expected);
  });

  const atTheCap = `${'1+'.repeat(49)}10`; // 100 characters: 49 ones and a ten
  const overTheCap = `${'1+'.repeat(50)}1`; // 101 characters

  it('takes a 100-character sum', () => {
    expect(atTheCap).toHaveLength(100);
    expect(amountFieldText(atTheCap, '', USD, MARKS)).toBe(atTheCap);
    expect(cents(atTheCap)).toBe(5900);
  });

  it('refuses a 101-character text', () => {
    expect(overTheCap).toHaveLength(101);
    expect(cents(overTheCap)).toBeNull();
    // Pasted, it is still not an amount.
    expect(cents(amountFieldText(overTheCap, '', USD, MARKS))).toBeNull();
  });
});
