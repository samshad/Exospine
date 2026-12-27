import { describe, expect, it } from 'vitest';
import {
  formatTaxRate,
  parseTaxRate,
  plainTaxRateText,
  taxRateFromThousandths,
  taxRateTextInMarks,
  type TaxRate,
} from '../..';

const rate = (text: string): TaxRate => {
  const r = parseTaxRate(text);
  if (!r.ok) throw new Error(`bad rate ${text}`);
  return r.value;
};

describe('tax rates', () => {
  it('holds rates as thousandths of a percent', () => {
    expect(rate('15')).toBe(15000);
    expect(rate('14.975')).toBe(14975);
    expect(rate('99.999')).toBe(99999);
    expect(rate('0')).toBe(0);
    expect(rate(' 7.5 ')).toBe(7500);
  });

  it('refuses 100% and above, bad text and over-precise rates', () => {
    expect(parseTaxRate('100')).toEqual({ ok: false, error: 'out-of-range' });
    expect(parseTaxRate('100.000')).toEqual({ ok: false, error: 'out-of-range' });
    expect(parseTaxRate('1000')).toEqual({ ok: false, error: 'out-of-range' });
    expect(parseTaxRate('999')).toEqual({ ok: false, error: 'out-of-range' });
    expect(parseTaxRate('-1')).toEqual({ ok: false, error: 'invalid-rate' });
    expect(parseTaxRate('abc')).toEqual({ ok: false, error: 'invalid-rate' });
    expect(parseTaxRate('')).toEqual({ ok: false, error: 'invalid-rate' });
    expect(parseTaxRate('1.2345')).toEqual({ ok: false, error: 'too-many-decimals' });
  });

  it('checks thousandths directly', () => {
    expect(taxRateFromThousandths(99999).ok).toBe(true);
    expect(taxRateFromThousandths(100000)).toEqual({ ok: false, error: 'out-of-range' });
    expect(taxRateFromThousandths(-1).ok).toBe(false);
    expect(taxRateFromThousandths(1.5).ok).toBe(false);
  });

  it('reads and writes the decimal mark the person chose', () => {
    const comma = { decimal: ',', thousands: '.' };
    const parsed = parseTaxRate('14,975', comma);
    expect(parsed).toEqual({ ok: true, value: 14975 });
    expect(parseTaxRate('100,5', comma)).toEqual({ ok: false, error: 'out-of-range' });
    expect(parseTaxRate('14.975', comma)).toEqual({ ok: false, error: 'invalid-rate' });
    expect(parseTaxRate('14,9751', comma)).toEqual({ ok: false, error: 'too-many-decimals' });
    expect(formatTaxRate(rate('14.975'), comma)).toBe('14,975');
    expect(formatTaxRate(rate('15'), comma)).toBe('15');
  });

  it('formats without trailing zeros', () => {
    expect(formatTaxRate(rate('14.975'))).toBe('14.975');
    expect(formatTaxRate(rate('15'))).toBe('15');
    expect(formatTaxRate(rate('7.5'))).toBe('7.5');
    expect(formatTaxRate(rate('0.05'))).toBe('0.05');
    expect(formatTaxRate(rate('0'))).toBe('0');
  });
});

const COMMA_DOT = { thousands: ',', decimal: '.' };
const DOT_COMMA = { thousands: '.', decimal: ',' };
const SPACE_COMMA = { thousands: ' ', decimal: ',' };
const QUOTE = { thousands: '', decimal: "'" };
const DOLLAR = { thousands: '.', decimal: '$' };
const FORMATS = [COMMA_DOT, DOT_COMMA, SPACE_COMMA, QUOTE, DOLLAR];
const PAIRS = FORMATS.flatMap((from) => FORMATS.map((to) => ({ from, to })));

describe('a typed rate in other marks', () => {
  it.each([
    ['7.5', COMMA_DOT, SPACE_COMMA, '7,5'],
    ['14,975', DOT_COMMA, COMMA_DOT, '14.975'],
    [' 7.50 ', COMMA_DOT, QUOTE, " 7'50 "],
    ['7.5', COMMA_DOT, DOLLAR, '7$5'],
    ['15', COMMA_DOT, DOT_COMMA, '15'],
    // Not a rate where it was typed: it must not become one.
    ['1.5', SPACE_COMMA, COMMA_DOT, '1/5'],
    ['1,5', COMMA_DOT, DOT_COMMA, '1/5'],
    ["1'5", COMMA_DOT, QUOTE, '1/5'],
    // Not a rate in either.
    ['1,5', COMMA_DOT, QUOTE, '1,5'],
    ['1.2345', COMMA_DOT, DOT_COMMA, '1.2345'],
    ['100.5', COMMA_DOT, DOT_COMMA, '100.5'],
    ['abc', COMMA_DOT, DOT_COMMA, 'abc'],
    ['', COMMA_DOT, DOT_COMMA, ''],
  ])('writes %j from %j to %j as %j', (text, from, to, written) => {
    expect(taxRateTextInMarks(text, from, to)).toBe(written);
  });

  it.each(PAIRS)('is the same rate, or unread before and after: $from to $to', ({ from, to }) => {
    const shapes = ['7_5', ' 14_975 ', '0_05', '1_2345', '99_999', '100_5', '1_000_5', '_5', '7_'];
    const texts = [
      ...['', ' ', '0', '7', ' 7 ', '99', '100', '1000', 'abc', '-1', '7%', '1.000,5', '1,000.5'],
      ...['.', ',', "'", '$', '/', ' ', ';'].flatMap((sign) =>
        shapes.map((shape) => shape.split('_').join(sign)),
      ),
    ];
    const read = (text: string, marks: typeof from) => {
      const parsed = parseTaxRate(text, marks);
      return parsed.ok ? parsed.value : 'unread';
    };
    expect(texts.map((text) => [text, read(taxRateTextInMarks(text, from, to), to)])).toEqual(
      texts.map((text) => [text, read(text, from)]),
    );
  });

  it.each(PAIRS)('keeps its plain form there and back: $from to $to', ({ from, to }) => {
    for (const text of ['7.5', '7,5', "7'5", '7;5', '15', '1.2345', 'abc', '']) {
      const there = taxRateTextInMarks(text, from, to);
      const back = taxRateTextInMarks(there, to, from);
      expect(plainTaxRateText(there, to)).toBe(plainTaxRateText(text, from));
      expect(plainTaxRateText(back, from)).toBe(plainTaxRateText(text, from));
    }
  });

  it('has a plain form that tells a used rate from an unused one', () => {
    expect(plainTaxRateText('7,5', DOT_COMMA)).toBe('7.5');
    expect(plainTaxRateText('7.5', DOT_COMMA)).toBe('7/5');
  });
});
