import { describe, expect, it } from 'vitest';
import type { CurrencyCode } from '../currency-code';
import type { CurrencyInfo } from '../currency-registry';
import { amountMessage } from '../amount-message';

const info = (code: string, exponent: number): CurrencyInfo => ({
  code: code as CurrencyCode,
  name: code,
  exponent,
  isCustom: false,
});

describe('amountMessage', () => {
  it('words the decimals problem by currency', () => {
    expect(amountMessage('too-many-decimals', info('CAD', 2))).toBe(
      'CAD amounts can have at most 2 decimals',
    );
    expect(amountMessage('too-many-decimals', info('JPY', 0))).toBe(
      "JPY amounts can't have decimals",
    );
  });
  it('words the other problems', () => {
    const cad = info('CAD', 2);
    expect(amountMessage('empty', cad)).toBe('Enter an amount above zero');
    expect(amountMessage('not-above-zero', cad)).toBe('Enter an amount above zero');
    expect(amountMessage('divide-by-zero', cad)).toBe("You can't divide by zero");
    expect(amountMessage('not-a-number', cad)).toBe('Enter a number, or a sum like 12.50+3.20');
    expect(amountMessage('too-large', cad)).toBe('This amount is too large');
  });
});
