import { describe, expect, it } from 'vitest';
import {
  amountTermRange,
  buildCurrencyRegistry,
  DEFAULT_MARKS,
  parseCurrencyCode,
  parseSearch,
  type CurrencyInfo,
  type SearchTerm,
} from '../..';

function info(code: string): CurrencyInfo {
  const r = buildCurrencyRegistry();
  const c = parseCurrencyCode(code);
  if (!r.ok || !c.ok) throw new Error('setup');
  const f = r.value.find(c.value);
  if (!f.ok) throw new Error('setup');
  return f.value;
}
const USD = info('USD');
const JPY = info('JPY');
const parse = (t: string) => parseSearch(t, DEFAULT_MARKS);
const texts = (t: string) =>
  parse(t).map((c) => c.map((x) => (x.kind === 'text' ? x.text : x.kind)));
const amount = (whole: string, fraction: string): Extract<SearchTerm, { kind: 'amount' }> => ({
  kind: 'amount',
  whole,
  fraction,
});

describe('parseSearch', () => {
  it('finds an amount copied from the screen, with the joiner after its sign', () => {
    expect(parse('\u2212\u2060$12.50')).toEqual(parse('\u2212$12.50'));
  });

  it('ANDs words by space, && and AND', () => {
    expect(texts('costco milk')).toEqual([['costco'], ['milk']]);
    expect(texts('costco && milk AND eggs')).toEqual([['costco'], ['milk'], ['eggs']]);
  });
  it('ORs words joined by || and OR', () => {
    expect(texts('costco || walmart')).toEqual([['costco', 'walmart']]);
    expect(texts('a OR b OR c milk')).toEqual([['a', 'b', 'c'], ['milk']]);
  });
  it('ignores dangling operators and empty text', () => {
    expect(parse('')).toEqual([]);
    expect(texts('|| a &&')).toEqual([['a']]);
  });
  it('folds accents and case', () => {
    expect(texts('Café')).toEqual([['cafe']]);
  });
  it('makes a number an amount and a text term', () => {
    expect(parse('12.5')).toEqual([[{ kind: 'text', text: '12.5' }, amount('12', '5')]]);
    expect(parse('1,250.50')[0]).toContainEqual(amount('1250', '50'));
  });
  it('splits on || and && without spaces, but AND and OR only as whole words', () => {
    expect(texts('costco||walmart')).toEqual([['costco', 'walmart']]);
    expect(texts('costco&&walmart')).toEqual([['costco'], ['walmart']]);
    expect(texts('ORANGE ANDROID')).toEqual([['orange'], ['android']]);
    expect(texts('at&t')).toEqual([['at&t']]);
  });
  it('drops a leading sign or currency symbol from the amount term', () => {
    expect(parse('$12.50')).toEqual([[{ kind: 'text', text: '$12.50' }, amount('12', '50')]]);
    expect(parse('-12')).toEqual([[{ kind: 'text', text: '-12' }, amount('12', '')]]);
    expect(parse('€1,200')[0]).toContainEqual(amount('1200', ''));
    expect(parse('-$5')[0]).toContainEqual(amount('5', ''));
    expect(parse('$-5')[0]).toContainEqual(amount('5', ''));
    expect(texts('$')).toEqual([['$']]);
    expect(texts('$$5')).toEqual([['$$5']]);
  });
  it('honours the decimal mark', () => {
    const c = parseSearch('12,5', { decimal: ',', thousands: '.' });
    expect(c[0]).toContainEqual(amount('12', '5'));
  });
  it('strips thousands separator only when 3-digit grouping holds', () => {
    const eu = { decimal: ',', thousands: '.' };
    expect(parseSearch('1.250,50', eu)[0]).toContainEqual(amount('1250', '50'));
    expect(parseSearch('1.250.000', eu)[0]).toContainEqual(amount('1250000', ''));
    expect(parseSearch('12.50', eu)[0]?.some((t) => t.kind === 'amount')).toBe(false);
    expect(parseSearch('12.5', eu)[0]?.some((t) => t.kind === 'amount')).toBe(false);
    expect(parseSearch('.500', eu)[0]?.some((t) => t.kind === 'amount')).toBe(false);
    expect(parseSearch('12,50', DEFAULT_MARKS)[0]?.some((t) => t.kind === 'amount')).toBe(false);
    expect(parseSearch('1,2345', DEFAULT_MARKS)[0]?.some((t) => t.kind === 'amount')).toBe(false);
  });
  it('makes a four digit number a year too', () => {
    expect(parse('2026')[0]).toContainEqual({ kind: 'year', year: 2026 });
    expect(parse('99')[0]?.some((t) => t.kind === 'year')).toBe(false);
  });
  it.each([
    ['999', false],
    ['1000', true],
    ['9999', true],
    ['10000', false],
  ])('reads %s as a year: %s', (typed, isYear) => {
    expect(parse(typed)[0]?.some((t) => t.kind === 'year')).toBe(isYear);
  });

  it('reads date phrases and ISO dates', () => {
    expect(parse('march 10 2026')).toEqual([[{ kind: 'date', date: '2026-03-10' }]]);
    expect(parse('Mar 10, 2026 milk')[0]).toEqual([{ kind: 'date', date: '2026-03-10' }]);
    expect(parse('2026-03-10')[0]?.[0]).toEqual({ kind: 'date', date: '2026-03-10' });
  });
  it('keeps a bad date phrase as words', () => {
    expect(parse('february 30 2026')).toHaveLength(3);
  });
  it('keeps the first 20 terms', () => {
    const words = Array.from({ length: 25 }, (_, i) => `w${String(i)}`).join(' ');
    const out = parse(words);
    expect(out).toHaveLength(20);
    expect(out[19]).toEqual([{ kind: 'text', text: 'w19' }]);
  });
});

describe('amountTermRange', () => {
  it('turns decimals into a range', () => {
    expect(amountTermRange(amount('12', '5'), USD)).toEqual([1250, 1259]);
    expect(amountTermRange(amount('12', '50'), USD)).toEqual([1250, 1250]);
    expect(amountTermRange(amount('12', ''), USD)).toEqual([1200, 1299]);
  });
  it('uses the currency exponent', () => {
    expect(amountTermRange(amount('12', ''), JPY)).toEqual([12, 12]);
  });
  it('returns null for too many decimals', () => {
    expect(amountTermRange(amount('12', '505'), USD)).toBeNull();
    expect(amountTermRange(amount('12', '5'), JPY)).toBeNull();
  });
  it('returns null for a huge number', () => {
    expect(amountTermRange(amount('9'.repeat(30), ''), USD)).toBeNull();
  });
});
