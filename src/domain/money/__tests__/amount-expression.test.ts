import { describe, expect, it } from 'vitest';
import {
  createCurrencyRegistry,
  evaluateAmountExpression,
  parseCurrencyCode,
  type CurrencyInfo,
} from '../..';

const reg = (() => {
  const r = createCurrencyRegistry();
  if (!r.ok) throw new Error(r.error);
  return r.value;
})();
const cur = (t: string): CurrencyInfo => {
  const c = parseCurrencyCode(t);
  const f = c.ok ? reg.find(c.value) : undefined;
  if (!f?.ok) throw new Error(t);
  return f.value;
};
const CAD = cur('CAD');
const JPY = cur('JPY');

const value = (text: string, c: CurrencyInfo = CAD) => {
  const r = evaluateAmountExpression(text, c);
  if (!r.ok) throw new Error(`${text}: ${r.error}`);
  return r.value;
};
const error = (text: string, c: CurrencyInfo = CAD) => {
  const r = evaluateAmountExpression(text, c);
  if (r.ok) throw new Error(`${text}: expected an error`);
  return r.error;
};

describe('evaluateAmountExpression: plain amounts', () => {
  it('matches the amount parser and is not an expression', () => {
    expect(value('12.50')).toEqual({ amount: 1250, isExpression: false });
    expect(value(' 1,234.5 ')).toEqual({ amount: 123450, isExpression: false });
    expect(value('1500', JPY)).toEqual({ amount: 1500, isExpression: false });
  });
  it('maps parser errors', () => {
    expect(error('')).toBe('empty');
    expect(error('   ')).toBe('empty');
    expect(error('abc')).toBe('not-a-number');
    expect(error('1.234')).toBe('too-many-decimals');
    expect(error('-5')).toBe('not-above-zero');
    expect(error('\u22125')).toBe('not-above-zero');
    expect(error('0')).toBe('not-above-zero');
    expect(error('99999999999999999')).toBe('too-large');
  });
});

describe('evaluateAmountExpression: sums', () => {
  it('adds and subtracts', () => {
    expect(value('12.50+3.20')).toEqual({ amount: 1570, isExpression: true });
    expect(value('20-4.5')).toEqual({ amount: 1550, isExpression: true });
    expect(value('20\u22124.5').amount).toBe(1550);
  });
  it('multiplies with every sign', () => {
    for (const op of ['*', 'x', 'X', '\u00d7']) expect(value(`2.50${op}4`).amount).toBe(1000);
  });
  it('divides with every sign', () => {
    for (const op of ['/', '\u00f7']) expect(value(`45${op}3`).amount).toBe(1500);
  });
  it('honours precedence, brackets and spaces', () => {
    expect(value('2 + 3 * 4').amount).toBe(1400);
    expect(value('(2 + 3) * 4').amount).toBe(2000);
    expect(value('1,000 + 1').amount).toBe(100100);
  });
  it('supports a leading minus', () => {
    expect(value('-5+10').amount).toBe(500);
    expect(value('10+-5').amount).toBe(500);
    expect(value('-(2-10)').amount).toBe(800);
  });
  it('takes one leading plus', () => {
    expect(value('+12.50')).toEqual({ amount: 1250, isExpression: false });
    expect(value(' + 12.50').amount).toBe(1250);
    expect(value('+12.50+3.20')).toEqual({ amount: 1570, isExpression: true });
    expect(value('+(2+3)').amount).toBe(500);
    for (const text of ['+', '+ ', '++5', '+-5', '+\u22125', '-+5', '+ +5', '+x5'])
      expect(error(text)).toBe('not-a-number');
  });
  it('keeps exact fractions mid-calculation', () => {
    expect(value('10/3*3').amount).toBe(1000);
    expect(value('1/3+1/3+1/3').amount).toBe(100);
  });
});

describe('evaluateAmountExpression: errors', () => {
  it('refuses results that are not whole Minor Units', () => {
    expect(error('10/3')).toBe('too-many-decimals');
    expect(error('1.005+1')).toBe('too-many-decimals');
    expect(error('10/4', JPY)).toBe('too-many-decimals');
  });
  it('refuses division by zero', () => {
    expect(error('5/0')).toBe('divide-by-zero');
    expect(error('5/(2-2)')).toBe('divide-by-zero');
  });
  it('refuses nonsense and long text', () => {
    expect(error('5+')).toBe('not-a-number');
    expect(error('(5+3')).toBe('not-a-number');
    expect(error('5++')).toBe('not-a-number');
    expect(error('5+abc')).toBe('not-a-number');
    expect(error(`1${'+1'.repeat(60)}`)).toBe('not-a-number');
  });
  it('calls malformed text after a minus malformed, not negative', () => {
    expect(error('-abc')).toBe('not-a-number');
    expect(error('-')).toBe('not-a-number');
    expect(error('- ')).toBe('not-a-number');
    expect(error('-1.2.3')).toBe('not-a-number');
  });
  it('still calls a plain negative number not above zero', () => {
    expect(error('-5')).toBe('not-above-zero');
    expect(error('-0')).toBe('not-above-zero');
  });
  it('refuses zero or negative results', () => {
    expect(error('5-5')).toBe('not-above-zero');
    expect(error('5-6')).toBe('not-above-zero');
  });
  it('refuses results over the largest amount', () => {
    expect(error('9000000000000*1000')).toBe('too-large');
  });
});

describe('evaluateAmountExpression: allowZero', () => {
  const ask = (text: string, allowZero: boolean) =>
    evaluateAmountExpression(text, CAD, undefined, { allowZero });
  it('refuses zero by default and accepts it when asked', () => {
    expect(error('0')).toBe('not-above-zero');
    expect(error('5-5')).toBe('not-above-zero');
    expect(ask('0', true)).toMatchObject({ ok: true, value: { amount: 0 } });
    expect(ask('5-5', true)).toMatchObject({ ok: true, value: { amount: 0 } });
  });
  it('still refuses negatives', () => {
    expect(ask('-1', true)).toEqual({ ok: false, error: 'not-above-zero' });
    expect(ask('1-5', true)).toEqual({ ok: false, error: 'not-above-zero' });
  });
});
