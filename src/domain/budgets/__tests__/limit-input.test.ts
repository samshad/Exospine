import { describe, expect, it } from 'vitest';
import { currencyInfoFor, DEFAULT_MARKS, parseLimitInput, shareText } from '../..';
import { USD } from '../../__tests__/standard-entry-fixtures';

const usd = currencyInfoFor(USD);
const INVALID = 'Enter a valid amount of 0 or more.';

describe('parseLimitInput (stories 71, 72)', () => {
  it('removes the limit for blank or zero text', () => {
    for (const mode of ['fixed', 'percentage'] as const)
      for (const text of ['', '  ', '0', '0.00'])
        expect(parseLimitInput(text, mode, usd)).toEqual({ ok: true, value: null });
  });

  it('reads a fixed amount in Minor Units', () => {
    expect(parseLimitInput('1,200.50', 'fixed', usd)).toEqual({
      ok: true,
      value: { limitAmount: 120050, limitShare: null },
    });
  });

  it('reads a percent as basis points', () => {
    expect(parseLimitInput('25.5', 'percentage', usd)).toEqual({
      ok: true,
      value: { limitAmount: null, limitShare: 2550 },
    });
    expect(parseLimitInput('1000', 'percentage', usd)).toEqual({
      ok: true,
      value: { limitAmount: null, limitShare: 100_000 },
    });
  });

  it('gives the one invalid text for every parse failure', () => {
    const bad: [string, 'fixed' | 'percentage'][] = [
      ['abc', 'fixed'],
      ['-5', 'fixed'],
      ['1.234', 'fixed'],
      ['99999999999999999999', 'fixed'],
      ['12.345', 'percentage'],
      ['-1', 'percentage'],
      ['x', 'percentage'],
    ];
    for (const [text, mode] of bad)
      expect(parseLimitInput(text, mode, usd)).toEqual({ ok: false, error: INVALID });
  });

  it('reads a percent with two decimals whatever the currency decimals are', () => {
    const jpy = { ...usd, exponent: 0 };
    expect(parseLimitInput('12.5', 'percentage', jpy)).toEqual({
      ok: true,
      value: { limitAmount: null, limitShare: 1250 },
    });
    expect(parseLimitInput('12.5', 'fixed', jpy)).toEqual({ ok: false, error: INVALID });
  });

  it('refuses a percent above 1000%', () => {
    expect(parseLimitInput('1000.01', 'percentage', usd)).toEqual({
      ok: false,
      error: 'Percent cannot exceed 1000%.',
    });
  });
});

describe('shareText', () => {
  it('writes basis points as percent text without trailing zeros', () => {
    expect(shareText(2500, DEFAULT_MARKS)).toBe('25%');
    expect(shareText(3750, DEFAULT_MARKS)).toBe('37.5%');
    expect(shareText(9999, { decimal: ',', thousands: '.' })).toBe('99,99%');
  });
});
