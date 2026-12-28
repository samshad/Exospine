import { describe, expect, it } from 'vitest';
import {
  inclusiveTax,
  MAX_MINOR_UNITS,
  minorUnits,
  parseTaxRate,
  preTaxAmount,
  type MinorUnits,
  type TaxRate,
} from '../..';

const m = (n: number): MinorUnits => {
  const r = minorUnits(n);
  if (!r.ok) throw new Error('bad amount');
  return r.value;
};
const rate = (text: string): TaxRate => {
  const r = parseTaxRate(text);
  if (!r.ok) throw new Error(`bad rate ${text}`);
  return r.value;
};

describe('inclusiveTax', () => {
  it('works inside the amount: 115.00 at 15% is 15.00', () => {
    expect(inclusiveTax(m(11500), rate('15'))).toBe(1500);
  });

  it('is zero at a 0% rate or a 0 amount', () => {
    expect(inclusiveTax(m(11500), rate('0'))).toBe(0);
    expect(inclusiveTax(m(0), rate('15'))).toBe(0);
  });

  it('handles 0-decimal currencies, including an exact half', () => {
    expect(inclusiveTax(m(115), rate('15'))).toBe(15);
    expect(inclusiveTax(m(21), rate('10'))).toBe(2); // 1.909
    expect(inclusiveTax(m(6), rate('25'))).toBe(1); // 1.2
    expect(inclusiveTax(m(9), rate('20'))).toBe(2); // exactly 1.5
    expect(inclusiveTax(m(15), rate('20'))).toBe(3); // exactly 2.5
  });

  it('handles 2-decimal currencies, including an exact half', () => {
    expect(inclusiveTax(m(10009), rate('20'))).toBe(1668); // 1668.17
    expect(inclusiveTax(m(10003), rate('20'))).toBe(1667); // 1667.17
    expect(inclusiveTax(m(10005), rate('20'))).toBe(1668); // exactly 1667.5
  });

  it('handles 3-decimal currencies, including an exact half', () => {
    expect(inclusiveTax(m(115000), rate('15'))).toBe(15000);
    expect(inclusiveTax(m(1000005), rate('20'))).toBe(166668); // 166667.5 -> 166668
    expect(inclusiveTax(m(1234567), rate('14.975'))).toBe(160797); // 160797.05
  });

  it('is exact for the largest storable amount at 99.999%', () => {
    expect(inclusiveTax(m(MAX_MINOR_UNITS), rate('99.999'))).toBe(4503577109259768);
    expect(inclusiveTax(m(MAX_MINOR_UNITS), rate('0'))).toBe(0);
  });
});

describe('inclusiveTax across the rate and currency matrix', () => {
  // tax = amount x rate / (100 + rate), worked in thousandths: amount x R / (100_000 + R).
  // 0-decimal: JPY-like. 2-decimal: USD-like. 3-decimal: KWD-like (amounts in minor units).
  it.each([
    // 0%: nothing is inside the amount, whatever the currency.
    ['0%, 0-decimal', 115, '0', 0], // 115 x 0 / 100_000 = 0
    ['0%, 2-decimal', 11500, '0', 0], // 11_500 x 0 / 100_000 = 0
    ['0%, 3-decimal', 115000, '0', 0], // 115_000 x 0 / 100_000 = 0
    // 14.975%: R = 14_975, divisor 114_975.
    ['14.975%, 0-decimal', 1000, '14.975', 130], // 1_000 x 14_975 = 14_975_000; 114_975 x 130 = 14_946_750; rest 28_250 = .246 -> 130
    ['14.975%, 2-decimal', 50000, '14.975', 6512], // 748_750_000; 114_975 x 6_512 = 748_717_200; rest 32_800 = .285 -> 6_512
    ['14.975%, 3-decimal', 2000000, '14.975', 260491], // 29_950_000_000; 114_975 x 260_491 = 29_949_952_725; rest 47_275 = .411 -> 260_491
    // 99.999%: R = 99_999, divisor 199_999.
    ['99.999%, 0-decimal', 1000, '99.999', 500], // 99_999_000; 199_999 x 499 = 99_799_501; rest 199_499 = .9975 -> 500
    ['99.999%, 2-decimal', 12345, '99.999', 6172], // 1_234_487_655; 199_999 x 6_172 = 1_234_393_828; rest 93_827 = .469 -> 6_172
    ['99.999%, 3-decimal', 1000000, '99.999', 499997], // 99_999_000_000; 199_999 x 499_997 = 99_998_900_003; rest 99_997 = .49999 -> 499_997
  ])('%s', (_name, amount, text, expected) => {
    expect(inclusiveTax(m(amount), rate(text))).toBe(expected);
  });

  // An exact half cannot happen at these three rates: the tax is a reduced fraction whose
  // denominator is odd (15% = 3a/23, 14.975% = 599a/4599, 99.999% = 99_999a/199_999), and an
  // odd denominator never gives a remainder of exactly one half. So the checks below sit on
  // either side of the half-way point, which is where a wrong rounding rule would show.
  it('rounds just above and just below a half at 15%', () => {
    expect(inclusiveTax(m(4), rate('15'))).toBe(1); // 4 x 3 / 23 = 12/23 = .5217 -> up
    expect(inclusiveTax(m(19), rate('15'))).toBe(2); // 19 x 3 / 23 = 57/23 = 2.478 -> down
  });

  it('rounds just above and just below a half at 14.975%', () => {
    expect(inclusiveTax(m(1954), rate('14.975'))).toBe(255); // 599 x 1_954 = 1_170_446 = 4_599 x 254 + 2_300; 2_300/4_599 = .5001 -> up
    expect(inclusiveTax(m(2645), rate('14.975'))).toBe(344); // 599 x 2_645 = 1_584_355 = 4_599 x 344 + 2_299; 2_299/4_599 = .4999 -> down
  });

  it('rounds just below a half at 99.999%', () => {
    expect(inclusiveTax(m(1), rate('99.999'))).toBe(0); // 99_999 / 199_999 = .49999 -> 0
    expect(inclusiveTax(m(5), rate('99.999'))).toBe(2); // 499_995 / 199_999 = 2.49999 -> 2
  });
});

describe('preTaxAmount', () => {
  it('is the amount minus the tax and leaves the amount alone', () => {
    const amount = m(11500);
    expect(preTaxAmount(amount, m(1500))).toEqual({ ok: true, value: 10000 });
    expect(amount).toBe(11500);
  });

  it('refuses tax larger than the amount', () => {
    expect(preTaxAmount(m(100), m(101))).toEqual({ ok: false, error: 'tax-exceeds-amount' });
    expect(preTaxAmount(m(100), m(100))).toEqual({ ok: true, value: 0 });
  });
});
