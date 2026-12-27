import { describe, expect, it } from 'vitest';
import { parseCurrencyCode } from '../../money/currency-code';
import { createCurrencyRegistry } from '../../money/currency-registry';
import { minorUnits } from '../../money/money';
import {
  CSV_DATE_FORMATS,
  formatCsvAmount,
  formatCsvTime,
  parseCsvAmount,
  parseCsvDate,
  parseCsvTime,
  readCsvAmount,
} from '../index';

const usd = parseCurrencyCode('USD');
const jpy = parseCurrencyCode('JPY');
const kwd = parseCurrencyCode('KWD');
const eur = parseCurrencyCode('EUR');
const cad = parseCurrencyCode('CAD');

function mustOk<T>(res: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!res.ok) throw new Error(`Expected ok, got err: ${String(res.error)}`);
  return res.value;
}

describe('formatCsvAmount', () => {
  const registry = mustOk(createCurrencyRegistry());

  it('formats signed dot-decimal with exact currency exponent and no grouping', () => {
    const usdInfo = mustOk(registry.find(mustOk(usd)));
    const jpyInfo = mustOk(registry.find(mustOk(jpy)));
    const kwdInfo = mustOk(registry.find(mustOk(kwd)));

    expect(formatCsvAmount(mustOk(minorUnits(4000)), usdInfo, 'outflow')).toBe('-40.00');
    expect(formatCsvAmount(mustOk(minorUnits(123456)), usdInfo, 'inflow')).toBe('1234.56');
    expect(formatCsvAmount(mustOk(minorUnits(1500)), jpyInfo, 'inflow')).toBe('1500');
    expect(formatCsvAmount(mustOk(minorUnits(1250)), kwdInfo, 'inflow')).toBe('1.250');
    expect(formatCsvAmount(mustOk(minorUnits(0)), usdInfo, 'outflow')).toBe('0.00');
  });
});

describe('parseCsvAmount', () => {
  it('reads an amount copied from the screen, with the joiner after its sign', () => {
    const copied = parseCsvAmount('\u2212\u2060$40.00', { defaultCurrency: mustOk(usd) });
    expect(mustOk(copied)).toMatchObject({ amount: 4000, isNegative: true });
  });

  it('parses dash variants, +, brackets, grouping, "20.-", and decimal comma', () => {
    const u = mustOk(usd);
    const e = mustOk(eur);

    expect(mustOk(parseCsvAmount('-40.00', { defaultCurrency: u }))).toMatchObject({
      amount: 4000,
      isNegative: true,
      currency: u,
    });
    expect(mustOk(parseCsvAmount('−40.00', { defaultCurrency: u }))).toMatchObject({
      amount: 4000,
      isNegative: true,
    });
    expect(mustOk(parseCsvAmount('–40.00', { defaultCurrency: u }))).toMatchObject({
      amount: 4000,
      isNegative: true,
    });
    expect(mustOk(parseCsvAmount('(1,234.56)', { defaultCurrency: u }))).toMatchObject({
      amount: 123456,
      isNegative: true,
    });
    expect(mustOk(parseCsvAmount('+20.-', { defaultCurrency: u }))).toMatchObject({
      amount: 2000,
      isNegative: false,
    });
    expect(mustOk(parseCsvAmount("1'234.50", { defaultCurrency: u }))).toMatchObject({
      amount: 123450,
      isNegative: false,
    });
    expect(mustOk(parseCsvAmount('1.234,56 €', { decimalComma: true }))).toMatchObject({
      amount: 123456,
      isNegative: false,
      currency: e,
    });
    expect(mustOk(parseCsvAmount('EUR 99,50', { decimalComma: true }))).toMatchObject({
      amount: 9950,
      isNegative: false,
      currency: e,
    });
  });

  it('rejects > 1e12 major units and > 2^53 - 1 minor units with "Amount is too large"', () => {
    const u = mustOk(usd);
    const clf = mustOk(parseCurrencyCode('CLF'));

    const atCap = parseCsvAmount('1000000000000.00', { defaultCurrency: u });
    expect(atCap.ok).toBe(true);

    const overMajor = parseCsvAmount('1000000000000.01', { defaultCurrency: u });
    expect(overMajor).toEqual({ ok: false, error: 'Amount is too large' });

    const overMinor = parseCsvAmount('1000000000000.0000', { defaultCurrency: clf });
    expect(overMinor).toEqual({ ok: false, error: 'Amount is too large' });
  });

  it('enforces strict ISO 4217 validation via createCurrencyRegistry().find()', () => {
    const unknown = parseCsvAmount('XYZ 10.00');
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.error).toContain('Unknown currency');
    }
  });

  it('rejects ambiguous bare "$" unless resolved by a $-using account currency', () => {
    const unclear = parseCsvAmount('$42.50');
    expect(unclear).toEqual({
      ok: false,
      error: 'Unclear currency in amount: $42.50. Write its code, such as USD.',
    });

    const resolved = parseCsvAmount('$42.50', { defaultCurrency: mustOk(cad) });
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.value.currency).toBe(mustOk(cad));
      expect(resolved.value.amount).toBe(4250);
    }
  });

  it('gives no Minor Units while the currency is unknown, but keeps the sign and zero', () => {
    const waiting = { amount: null, currency: null };
    expect(readCsvAmount('-12.500')).toEqual({
      ok: true,
      value: { ...waiting, isNegative: true, isZero: false },
    });
    expect(readCsvAmount('0.00')).toEqual({
      ok: true,
      value: { ...waiting, isNegative: false, isZero: true },
    });
    expect(readCsvAmount('-$42.50')).toEqual({
      ok: true,
      value: { ...waiting, isNegative: true, isZero: false },
    });
    expect(readCsvAmount('not-a-number')).toEqual({ ok: false, error: 'Unable to parse amount' });
    expect(readCsvAmount('1000000000000.01')).toEqual({ ok: false, error: 'Amount is too large' });
  });

  it('refuses a plain number that has no currency', () => {
    expect(parseCsvAmount('12.50')).toEqual({ ok: false, error: 'Unable to parse amount' });
  });

  it('reads 12.500 and 12.50 as the same KWD amount', () => {
    for (const raw of ['12.500', '12.50']) {
      expect(mustOk(parseCsvAmount(raw, { currency: mustOk(kwd) })).amount).toBe(12500);
    }
  });

  it('rejects unreadable amounts with "Unable to parse amount"', () => {
    expect(parseCsvAmount('not-a-number', { defaultCurrency: mustOk(usd) })).toEqual({
      ok: false,
      error: 'Unable to parse amount',
    });
    expect(parseCsvAmount('10.50', { defaultCurrency: mustOk(jpy) })).toEqual({
      ok: false,
      error: 'Unable to parse amount',
    });
  });
});

describe('parseCsvDate, parseCsvTime, formatCsvTime', () => {
  it('parses ISO dates with optional T/space time and chosen formats', () => {
    expect(CSV_DATE_FORMATS).toContain('MM/DD/YYYY');
    expect(CSV_DATE_FORMATS).toContain('DD/MM/YYYY');

    expect(mustOk(parseCsvDate('2026-12-01'))).toEqual({ date: '2026-12-01', timeOfDay: null });
    expect(mustOk(parseCsvDate('2026-12-01T09:30:15'))).toEqual({
      date: '2026-12-01',
      timeOfDay: 9 * 3600 + 30 * 60 + 15,
    });
    expect(mustOk(parseCsvDate('2026-12-01 14:05'))).toEqual({
      date: '2026-12-01',
      timeOfDay: 14 * 3600 + 5 * 60,
    });

    expect(mustOk(parseCsvDate('01/02/2026', 'MM/DD/YYYY'))).toEqual({
      date: '2026-01-02',
      timeOfDay: null,
    });
    expect(mustOk(parseCsvDate('01/02/2026', 'DD/MM/YYYY'))).toEqual({
      date: '2026-02-01',
      timeOfDay: null,
    });
    expect(mustOk(parseCsvDate('25/12/2026'))).toEqual({
      date: '2026-12-25',
      timeOfDay: null,
    });
  });

  it('returns exact 02 §5.5 error strings for bad or impossible dates', () => {
    expect(parseCsvDate('01/02/2026')).toEqual({
      ok: false,
      error: "Failed to read the date: 01/02/2026. Use the 'Date Format' that matches your data.",
    });
    expect(parseCsvDate('2026-02-30')).toEqual({
      ok: false,
      error: 'Unreadable date',
    });
  });

  it('parses and formats HH:MM and HH:MM:SS times', () => {
    expect(mustOk(parseCsvTime(''))).toBeNull();
    expect(mustOk(parseCsvTime('09:30'))).toBe(9 * 3600 + 30 * 60);
    expect(mustOk(parseCsvTime('09:30:05'))).toBe(9 * 3600 + 30 * 60 + 5);
    expect(parseCsvTime('25:00').ok).toBe(false);

    expect(formatCsvTime(null)).toBe('');
    expect(formatCsvTime(9 * 3600 + 30 * 60)).toBe('09:30');
    expect(formatCsvTime(9 * 3600 + 30 * 60 + 5)).toBe('09:30:05');
  });
});
