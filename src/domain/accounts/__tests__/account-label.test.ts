import { describe, expect, it } from 'vitest';
import type { AccountId } from '../account';
import type { CurrencyCode } from '../../money/currency-code';
import { accountLabel, labelFor, onlyCurrencyAccountsText } from '../account-label';

describe('accountLabel', () => {
  it('adds the last four digits when there are some', () => {
    expect(accountLabel({ name: 'Chequing', last4: '1234' })).toBe('Chequing \u2022\u20221234');
  });
  it('is just the name without last four digits', () => {
    expect(accountLabel({ name: 'Cash', last4: null })).toBe('Cash');
    expect(accountLabel({ name: 'Cash', last4: '' })).toBe('Cash');
  });
});

describe('labelFor', () => {
  it('says "No account" for none and "Unknown account" for one that is not loaded', () => {
    const labels = new Map<AccountId, string>([['a' as AccountId, 'Cash']]);
    expect(labelFor(null, labels)).toBe('No account');
    expect(labelFor('zz' as AccountId, labels)).toBe('Unknown account');
    expect(labelFor('a' as AccountId, labels)).toBe('Cash');
  });
});

describe('onlyCurrencyAccountsText', () => {
  it('names the one currency the picker shows', () => {
    expect(onlyCurrencyAccountsText('CAD' as CurrencyCode)).toBe('Only CAD accounts are shown.');
  });
});
