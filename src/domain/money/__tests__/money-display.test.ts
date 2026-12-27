import { moneyText } from '@/test/money-text';
import { describe, expect, it, vi } from 'vitest';
import {
  createCurrencyRegistry,
  currencySymbol,
  DEFAULT_FORMATTING_SETTINGS,
  DEFAULT_MARKS,
  formatCount,
  formatMoneyDisplay,
  parseCurrencyCode,
  type CurrencyInfo,
} from '../..';

const reg = (() => {
  const r = createCurrencyRegistry();
  if (!r.ok) throw new Error(r.error);
  return r.value;
})();
const cur = (t: string): CurrencyInfo => {
  const code = parseCurrencyCode(t);
  if (!code.ok) throw new Error(code.error);
  const found = reg.find(code.value);
  if (!found.ok) throw new Error(found.error);
  return found.value;
};
const xyz: CurrencyInfo = { ...cur('USD'), code: 'XYZ' as CurrencyInfo['code'], isCustom: true };

describe('formatCount', () => {
  it('groups thousands with the chosen mark and never adds decimals', () => {
    expect(formatCount(0, DEFAULT_MARKS)).toBe('0');
    expect(formatCount(999, DEFAULT_MARKS)).toBe('999');
    expect(formatCount(1234, DEFAULT_MARKS)).toBe('1,234');
    expect(formatCount(1234567, { decimal: ',', thousands: '.' })).toBe('1.234.567');
    expect(formatCount(1234, { decimal: ',', thousands: ' ' })).toBe('1 234');
  });
});

describe('currencySymbol', () => {
  it('gives the narrow symbol', () => {
    expect(currencySymbol(cur('CAD').code)).toBe('$');
    expect(currencySymbol(cur('EUR').code)).toBe('€');
    expect(currencySymbol(cur('JPY').code)).toBe('¥');
  });
  it('is null when the symbol is the code or unknown', () => {
    expect(currencySymbol('XYZ' as CurrencyInfo['code'])).toBeNull();
    expect(currencySymbol('not a code' as CurrencyInfo['code'])).toBeNull();
  });
});

describe('formatMoneyDisplay', () => {
  it('joins the sign to the symbol after it, and adds nothing anywhere else', () => {
    expect(formatMoneyDisplay(-1200, cur('CAD'))).toBe('\u2212\u2060$12.00 CAD');
    expect(formatMoneyDisplay(250000, cur('USD'), { plusSign: true })).toBe('+\u2060$2,500.00 USD');
    const symbolLast = { ...DEFAULT_FORMATTING_SETTINGS, symbolFirst: false };
    expect(formatMoneyDisplay(1200, cur('CAD'))).toBe('$12.00 CAD');
    expect(formatMoneyDisplay(-1200, xyz)).toBe('\u221212.00 XYZ');
    expect(formatMoneyDisplay(-1200, cur('CAD'), { settings: symbolLast })).toBe(
      '\u221212.00 $ CAD',
    );
  });

  it('shows sign, symbol, amount and code', () => {
    expect(formatMoneyDisplay(-1200, cur('CAD'))).toBe(moneyText('\u2212$12.00 CAD'));
    expect(formatMoneyDisplay(-500, cur('EUR'))).toBe(moneyText('\u2212€5.00 EUR'));
    expect(formatMoneyDisplay(1200, cur('CAD'))).toBe('$12.00 CAD');
  });
  it('adds a plus sign only when asked and above zero', () => {
    expect(formatMoneyDisplay(250000, cur('USD'), { plusSign: true })).toBe(
      moneyText('+$2,500.00 USD'),
    );
    expect(formatMoneyDisplay(250000, cur('USD'))).toBe('$2,500.00 USD');
    expect(formatMoneyDisplay(-250000, cur('USD'), { plusSign: true })).toBe(
      moneyText('\u2212$2,500.00 USD'),
    );
  });
  it('has no sign on zero', () => {
    expect(formatMoneyDisplay(0, cur('USD'), { plusSign: true })).toBe('$0.00 USD');
  });
  it('handles zero-decimal currencies and groups thousands', () => {
    expect(formatMoneyDisplay(1500, cur('JPY'))).toBe('¥1,500 JPY');
    expect(formatMoneyDisplay(123456789, cur('USD'))).toBe('$1,234,567.89 USD');
  });
  it('shows the code alone when there is no symbol', () => {
    expect(formatMoneyDisplay(-1200, xyz)).toBe('\u221212.00 XYZ');
  });
  it('supports Symbol After with no double space when symbol is empty', () => {
    const after = { ...DEFAULT_FORMATTING_SETTINGS, symbolFirst: false };
    expect(formatMoneyDisplay(-1200, cur('CAD'), { settings: after })).toBe('\u221212.00 $ CAD');
    expect(formatMoneyDisplay(-1200, xyz, { settings: after })).toBe('\u221212.00 XYZ');
    expect(formatMoneyDisplay(1200, xyz, { settings: after, symbol: 'X' })).toBe('12.00 X XYZ');
  });
  it('formats custom thousands and decimal separators', () => {
    const eu = {
      ...DEFAULT_FORMATTING_SETTINGS,
      customNumberFormat: true,
      thousandsSeparator: '.',
      decimalSeparator: ',',
    };
    expect(formatMoneyDisplay(123456, cur('EUR'), { settings: eu })).toBe('€1.234,56 EUR');
    const noGroup = {
      ...DEFAULT_FORMATTING_SETTINGS,
      customNumberFormat: true,
      thousandsSeparator: '',
      decimalSeparator: '.',
    };
    expect(formatMoneyDisplay(123456, cur('USD'), { settings: noGroup })).toBe('$1234.56 USD');
  });
  it('only compacts when both compact option and shortNumbers=compact are set', () => {
    const compactSettings = { ...DEFAULT_FORMATTING_SETTINGS, shortNumbers: 'compact' as const };
    expect(formatMoneyDisplay(150000, cur('CAD'), { compact: true })).toBe('$1,500.00 CAD');
    expect(formatMoneyDisplay(150000, cur('CAD'), { settings: compactSettings })).toBe(
      '$1,500.00 CAD',
    );
    expect(
      formatMoneyDisplay(150000, cur('CAD'), { settings: compactSettings, compact: true }),
    ).toBe('$1.5K CAD');
  });
});

describe('currencySymbol cache', () => {
  it('builds one formatter per currency code', () => {
    const spy = vi.spyOn(Intl, 'NumberFormat');
    const code = parseCurrencyCode('CHF');
    if (!code.ok) throw new Error(code.error);
    const first = currencySymbol(code.value);
    const second = currencySymbol(code.value);
    expect(second).toBe(first);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(1);
  });
});
