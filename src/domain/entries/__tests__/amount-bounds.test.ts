import { describe, expect, it } from 'vitest';
import { amountBounds, createCurrencyRegistry, parseCurrencyCode, type CurrencyInfo } from '../..';

function info(code: string): CurrencyInfo {
  const r = createCurrencyRegistry();
  const c = parseCurrencyCode(code);
  if (!r.ok || !c.ok) throw new Error('setup');
  const f = r.value.find(c.value);
  if (!f.ok) throw new Error('setup');
  return f.value;
}
const USD = info('USD');
const JPY = info('JPY');
const lookup = (c: string) => (c === 'JPY' ? JPY : USD);

describe('amountBounds', () => {
  it('reads each bound in the currency decimals', () => {
    const b = amountBounds('12.50', '1,000', [USD.code, JPY.code], lookup);
    expect(b.get(USD.code)).toEqual({ min: 1250, max: 100000 });
    expect(b.get(JPY.code)).toEqual({ min: null, max: 1000 });
  });
  it('ignores an empty or bad bound', () => {
    const b = amountBounds('', 'abc', [USD.code], lookup);
    expect(b.get(USD.code)).toEqual({ min: null, max: null });
  });
  it('reads a bound with the number marks it is given', () => {
    const comma = { decimal: ',', thousands: '.' } as const;
    const b = amountBounds('50,00', '1.000,5', [USD.code], lookup, comma);
    expect(b.get(USD.code)).toEqual({ min: 5000, max: 100050 });
    expect(amountBounds('50,00', '', [USD.code], lookup).get(USD.code)?.min).toBe(500000);
  });
  it('ignores a negative bound', () => {
    expect(amountBounds('-5', '', [USD.code], lookup).get(USD.code)?.min).toBeNull();
  });
});
