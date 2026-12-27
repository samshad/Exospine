import { describe, expect, it } from 'vitest';
import { validateAccount } from '../account-validation';

const base = { name: 'Visa', last4: '', currency: 'usd', colour: null, defaultBookId: null };
const problems = (over: object) => {
  const r = validateAccount({ ...base, ...over });
  return r.ok ? [] : r.error;
};

describe('validateAccount', () => {
  it('trims, nulls empty last 4, upper-cases currency, defaults type to other', () => {
    expect(validateAccount({ ...base, name: '  Visa  ' })).toEqual({
      ok: true,
      value: { ...base, name: 'Visa', last4: null, currency: 'USD', type: 'other' },
    });
  });
  it('requires a name', () => {
    expect(problems({ name: '   ' })).toEqual(['name-required']);
  });
  it.each(['123', '12345', 'abcd', '12a4'])('refuses last 4 %s', (last4) => {
    expect(problems({ last4 })).toEqual(['last4-invalid']);
  });
  it('accepts four digits', () => {
    expect(problems({ last4: '0042' })).toEqual([]);
  });
  it('checks colour', () => {
    expect(problems({ colour: 0xff000000 })).toEqual([]);
    expect(problems({ colour: 0xffffffff })).toEqual([]);
    expect(problems({ colour: 0xfe000000 })).toEqual(['colour-invalid']);
    expect(problems({ colour: 0x100000000 })).toEqual(['colour-invalid']);
    expect(problems({ colour: 1.5 })).toEqual(['colour-invalid']);
  });
  it('lists problems in order', () => {
    expect(problems({ name: '', last4: '1', colour: 5 })).toEqual([
      'name-required',
      'last4-invalid',
      'colour-invalid',
    ]);
  });
});
