import type { CurrencyCode } from '@/domain';
import { describe, expect, it } from 'vitest';

import { chosenCurrency, nextCurrencyParam } from '../model/currency-filter';

const CAD = 'CAD' as CurrencyCode;
const USD = 'USD' as CurrencyCode;

describe('chosenCurrency', () => {
  it('reads a used code, ignoring case and spaces', () => {
    expect(chosenCurrency(' usd ', [CAD, USD])).toBe(USD);
  });

  it('shows everything when the code is missing, unknown or unused', () => {
    expect(chosenCurrency(null, [CAD, USD])).toBeNull();
    expect(chosenCurrency('', [CAD, USD])).toBeNull();
    expect(chosenCurrency('nope!', [CAD, USD])).toBeNull();
    expect(chosenCurrency('EUR', [CAD, USD])).toBeNull();
  });
});

describe('nextCurrencyParam', () => {
  it('chooses a code, or clears it when tapped again', () => {
    expect(nextCurrencyParam(null, CAD)).toBe('CAD');
    expect(nextCurrencyParam(CAD, USD)).toBe('USD');
    expect(nextCurrencyParam(CAD, CAD)).toBeNull();
  });
});
