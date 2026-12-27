import {
  type CurrencyInfo,
  type CurrencyCode,
  DEFAULT_FORMATTING_SETTINGS,
  formatMoneyDisplay,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { isLongAmount } from '../long-amount';

function currency(code: string, exponent: number, symbol?: string): CurrencyInfo {
  const isCustom = symbol !== undefined;
  return {
    code: code as CurrencyCode,
    name: code,
    exponent,
    isCustom,
    ...(isCustom && { symbol }),
  };
}
const CAD = currency('CAD', 2);
const JPY = currency('JPY', 0);
const KWD = currency('KWD', 3);
const POINTS = currency('LONGCODE10', 2, 'Points');

describe('isLongAmount', () => {
  it.each([
    ['an everyday amount', 123_456, CAD],
    ['a negative everyday amount', -88_888_888, CAD],
    ['a small amount with a long code', -88_888, POINTS],
  ])('says no for %s', (_name, minor, info) => {
    expect(isLongAmount(formatMoneyDisplay(minor, info))).toBe(false);
  });

  it.each([
    ['CAD', 888_888_888, -888_888_888, CAD],
    ['no decimals', -888_888_888, 8_888_888_888, JPY],
    ['three decimals', 8_888_888_888, -8_888_888_888, KWD],
    ['a long code', -88_888, 888_888, POINTS],
  ])('turns at 13 characters before the code: %s', (_name, atLimit, oneAbove, info) => {
    expect(isLongAmount(formatMoneyDisplay(atLimit, info))).toBe(false);
    expect(isLongAmount(formatMoneyDisplay(oneAbove, info))).toBe(true);
  });

  it('turns at 13 characters before the code at 30 px in a dialog too', () => {
    expect(isLongAmount(formatMoneyDisplay(-88_888_888, CAD), 30)).toBe(false);
    expect(isLongAmount(formatMoneyDisplay(888_888_888, CAD), 30)).toBe(false);
    expect(isLongAmount(formatMoneyDisplay(-888_888_888, CAD), 30)).toBe(true);
  });

  it('counts the digits when there is no thousands mark, and spaces when they are the mark', () => {
    const marks = (thousandsSeparator: string) => ({
      settings: { ...DEFAULT_FORMATTING_SETTINGS, customNumberFormat: true, thousandsSeparator },
    });
    expect(isLongAmount(formatMoneyDisplay(-88_888_888_888, JPY, marks('')))).toBe(false);
    expect(isLongAmount(formatMoneyDisplay(-888_888_888_888, JPY, marks('')))).toBe(true);
    expect(isLongAmount(formatMoneyDisplay(888_888_888, CAD, marks(' ')))).toBe(false);
    expect(isLongAmount(formatMoneyDisplay(-888_888_888, CAD, marks(' ')))).toBe(true);
  });
});
