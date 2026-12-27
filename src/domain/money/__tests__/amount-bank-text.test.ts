import { describe, expect, it } from 'vitest';

import {
  amountFieldText,
  amountTextInMarks,
  type CurrencyCode,
  currencyInfoFor,
  evaluateAmountExpression,
  isAmountSyntax,
  type NumberMarks,
  parseAmount,
  parseTolerantAmount,
} from '../..';

const USD = currencyInfoFor('USD' as CurrencyCode);
const DOT: NumberMarks = { decimal: '.', thousands: ',' };
const NARROW_COMMA: NumberMarks = { decimal: ',', thousands: '\u202f' };
const SPACE_COMMA: NumberMarks = { decimal: ',', thousands: ' ' };
const SPACES = [' ', '\u00a0', '\u202f', '\u2009'];

const read = (text: string, marks = DOT, allowZero = false) =>
  evaluateAmountExpression(text, USD, marks, { allowZero });

describe('a single number in brackets, as banks write a negative amount', () => {
  it.each(['(12.34)', ' ( 12.34 ) ', '+(12.34)', '((12.34))', '(1,234.00)'])(
    'refuses %j like a minus amount',
    (text) => {
      expect(read(text)).toEqual({ ok: false, error: 'not-above-zero' });
      expect(read(text, DOT, true)).toEqual({ ok: false, error: 'not-above-zero' });
    },
  );

  it.each([
    ['(12.34 + 2.66)', 1500],
    ['(12.50+3.20)*2', 3140],
    ['2*(5)', 1000],
    ['(2)*(3)', 600],
  ])('keeps %j as a sum', (text, amount) => {
    expect(read(text)).toEqual({ ok: true, value: { amount, isExpression: true } });
  });

  it('leaves an unfinished bracket unread', () => {
    expect(read('((12.34)')).toEqual({ ok: false, error: 'not-a-number' });
  });

  it.each(['(12.34)', '+(12.34)', '((12.34))'])(
    'refuses a pasted %j the same way as a typed one',
    (text) => {
      const held = amountFieldText(text, '', USD, DOT);
      expect(held).toBe(text);
      expect(read(held)).toEqual({ ok: false, error: 'not-above-zero' });
    },
  );
});

describe('a mark that is also a calculator sign', () => {
  it('does not make a plain number a sum', () => {
    expect(read('1x000', { decimal: '.', thousands: 'x' })).toEqual({
      ok: true,
      value: { amount: 100000, isExpression: false },
    });
  });
});

describe.each([SPACE_COMMA, NARROW_COMMA, { decimal: ',', thousands: '\u00a0' }])(
  'a space as the thousands mark (%j)',
  (marks) => {
    it.each(SPACES)('reads the space %j as that mark', (space) => {
      expect(parseAmount(`1${space}234,56`, USD, marks)).toEqual({ ok: true, value: 123456 });
      expect(read(`1${space}000,00 + 1`, marks)).toMatchObject({ value: { amount: 100100 } });
    });

    it('still refuses a space in an odd place', () => {
      expect(parseAmount('12\u00a050', USD, marks).ok).toBe(false);
    });
  },
);

describe('the readings that saved bounds rest on', () => {
  it('do not take another space for the mark', () => {
    const text = '1\u00a0234,56';
    expect(parseTolerantAmount(text, USD, SPACE_COMMA).ok).toBe(false);
    expect(isAmountSyntax(text, SPACE_COMMA)).toBe(false);
    expect(amountTextInMarks(text, SPACE_COMMA, DOT)).toBe('1/234.56');
  });

  it('do not take a space for a mark that is no space', () => {
    expect(parseAmount('1\u00a0234.56', USD, DOT).ok).toBe(false);
    expect(parseAmount('1 234.56', USD, DOT).ok).toBe(false);
  });
});
