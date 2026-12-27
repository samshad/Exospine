import { moneyText } from '@/test/money-text';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FORMATTING_SETTINGS,
  DEFAULT_MARKS,
  formatPercent,
  formatShortMoney,
  parseCurrencyCode,
  resolveNumberMarks,
  validateCustomSeparators,
  type CurrencyInfo,
} from '../..';

const cur = (code: string, exponent = 2, symbol?: string): CurrencyInfo => {
  const parsed = parseCurrencyCode(code);
  if (!parsed.ok) throw new Error(code);
  return {
    code: parsed.value,
    name: code,
    exponent,
    isCustom: symbol !== undefined,
    ...(symbol !== undefined ? { symbol } : {}),
  };
};

const CAD = cur('CAD');
const JPY = cur('JPY', 0);
const XYZ = cur('XYZ', 2, '');

describe('DEFAULT_FORMATTING_SETTINGS', () => {
  it('uses expected defaults from spec', () => {
    expect(DEFAULT_FORMATTING_SETTINGS).toEqual({
      customNumberFormat: false,
      thousandsSeparator: ',',
      decimalSeparator: '.',
      symbolFirst: true,
      shortNumbers: 'none',
      percentPrecision: 0,
      timeFormat: 'system',
      firstDayOfWeek: -1,
    });
  });
});

describe('validateCustomSeparators', () => {
  it('accepts valid single-character separators and empty thousands', () => {
    expect(validateCustomSeparators(',', '.')).toEqual({
      ok: true,
      value: { thousands: ',', decimal: '.' },
    });
    expect(validateCustomSeparators('.', ',')).toEqual({
      ok: true,
      value: { thousands: '.', decimal: ',' },
    });
    expect(validateCustomSeparators(' ', ',')).toEqual({
      ok: true,
      value: { thousands: ' ', decimal: ',' },
    });
    expect(validateCustomSeparators('', '.')).toEqual({
      ok: true,
      value: { thousands: '', decimal: '.' },
    });
  });

  it('rejects empty decimal separator', () => {
    expect(validateCustomSeparators(',', '')).toEqual({ ok: false, error: 'empty-decimal' });
  });

  it('rejects equal separators', () => {
    expect(validateCustomSeparators('.', '.')).toEqual({ ok: false, error: 'same-separator' });
    expect(validateCustomSeparators(',', ',')).toEqual({ ok: false, error: 'same-separator' });
  });

  it('rejects digits, signs, operators, whitespace decimal, or multi-char separators', () => {
    for (const bad of ['0', '9', '+', '-', '\u2212', '*', '/', '..', ',,']) {
      expect(validateCustomSeparators(',', bad)).toEqual({
        ok: false,
        error: 'invalid-separator',
      });
      expect(validateCustomSeparators(bad, '.')).toEqual({
        ok: false,
        error: 'invalid-separator',
      });
    }
    expect(validateCustomSeparators(',', ' ')).toEqual({
      ok: false,
      error: 'invalid-separator',
    });
  });
});

describe('resolveNumberMarks', () => {
  it('returns DEFAULT_MARKS when customNumberFormat is off', () => {
    expect(
      resolveNumberMarks({
        customNumberFormat: false,
        thousandsSeparator: '.',
        decimalSeparator: ',',
      }),
    ).toEqual(DEFAULT_MARKS);
  });

  it('returns custom marks when customNumberFormat is on and valid', () => {
    expect(
      resolveNumberMarks({
        customNumberFormat: true,
        thousandsSeparator: '.',
        decimalSeparator: ',',
      }),
    ).toEqual({ thousands: '.', decimal: ',' });
  });

  it('falls back to DEFAULT_MARKS when stored custom marks are invalid', () => {
    expect(
      resolveNumberMarks({
        customNumberFormat: true,
        thousandsSeparator: '.',
        decimalSeparator: '.',
      }),
    ).toEqual(DEFAULT_MARKS);
    expect(
      resolveNumberMarks({
        customNumberFormat: true,
        thousandsSeparator: ',',
        decimalSeparator: '',
      }),
    ).toEqual(DEFAULT_MARKS);
  });
});

describe('formatPercent', () => {
  it('formats with 0, 1, or 2 decimals and custom decimal mark', () => {
    expect(formatPercent(25, 0)).toBe('25%');
    expect(formatPercent(25, 1)).toBe('25.0%');
    expect(formatPercent(25.346, 2, { thousands: '.', decimal: ',' })).toBe('25,35%');
    expect(formatPercent(-5.5, 1)).toBe('\u22125.5%');
    expect(formatPercent(-0.001, 0)).toBe('0%');
  });
});

describe('formatShortMoney', () => {
  it('formats small amounts without suffix and large amounts with K/M/B/T', () => {
    expect(formatShortMoney(1200, CAD)).toBe('$12.00 CAD');
    expect(formatShortMoney(150000, CAD)).toBe('$1.5K CAD');
    expect(formatShortMoney(100000, CAD)).toBe('$1K CAD');
    expect(formatShortMoney(99999000, CAD)).toBe('$1M CAD');
    expect(formatShortMoney(250000000, CAD)).toBe('$2.5M CAD');
    expect(formatShortMoney(-1500, JPY)).toBe(moneyText('\u2212¥1.5K JPY'));
  });

  it('respects symbolFirst=false and custom decimal mark without double space', () => {
    const settings = {
      ...DEFAULT_FORMATTING_SETTINGS,
      customNumberFormat: true,
      thousandsSeparator: '.',
      decimalSeparator: ',',
      symbolFirst: false,
      shortNumbers: 'compact' as const,
    };
    expect(formatShortMoney(-150000, CAD, settings)).toBe('\u22121,5K $ CAD');
    expect(formatShortMoney(-150000, XYZ, settings)).toBe('\u22121,5K XYZ');
  });
});
