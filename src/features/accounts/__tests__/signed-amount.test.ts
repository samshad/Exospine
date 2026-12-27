import { currencyRegistry } from '@/components/domain';
import type { CurrencyCode } from '@/domain';
import { describe, expect, it } from 'vitest';

import { NEGATIVE_TYPED_TEXT } from '../model/account-messages';
import { readSignedAmount } from '../model/signed-amount';

const found = currencyRegistry.find('CAD' as CurrencyCode);
if (!found.ok) throw new Error('CAD missing');
const CAD = found.value;

describe('readSignedAmount', () => {
  it('signs the typed amount in Minor Units from the switch', () => {
    expect(readSignedAmount('12.50', CAD, false)).toEqual({ ok: true, amount: 1250 });
    expect(readSignedAmount('12.50', CAD, true)).toEqual({ ok: true, amount: -1250 });
  });
  it('accepts zero, and zero stays 0 when negative', () => {
    expect(readSignedAmount('0', CAD, true)).toEqual({ ok: true, amount: 0 });
  });
  it('sends a typed minus to the switch', () => {
    const refused = { ok: false, message: NEGATIVE_TYPED_TEXT };
    expect(readSignedAmount('-500', CAD, false)).toEqual(refused);
    expect(readSignedAmount('5-10', CAD, true)).toEqual(refused);
    expect(NEGATIVE_TYPED_TEXT).toBe(
      'Type the amount without a minus sign and turn on Negative amount.',
    );
  });
  it('uses the given text for an empty field, else the amount text', () => {
    expect(readSignedAmount('', CAD, false, 'Enter the balance you counted.')).toEqual({
      ok: false,
      message: 'Enter the balance you counted.',
    });
    expect(readSignedAmount('', CAD, false)).toEqual({
      ok: false,
      message: 'Enter an amount above zero',
    });
  });
  it('words other problems by currency', () => {
    expect(readSignedAmount('1.234', CAD, false)).toEqual({
      ok: false,
      message: 'CAD amounts can have at most 2 decimals',
    });
  });
});
