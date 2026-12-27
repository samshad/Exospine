import { describe, expect, it } from 'vitest';

import type { Account } from '../../accounts/account';
import { currenciesOfAccounts } from '../filter-clean';

const withCurrency = (currency: string) => ({ currency }) as Account;

describe('currenciesOfAccounts', () => {
  it('lists each currency once, A to Z', () => {
    const accounts = ['USD', 'CAD', 'USD', 'EUR'].map(withCurrency);
    expect(currenciesOfAccounts(accounts)).toEqual(['CAD', 'EUR', 'USD']);
  });

  it('is empty without Accounts', () => {
    expect(currenciesOfAccounts([])).toEqual([]);
  });
});
