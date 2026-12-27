import { currencyRegistry } from '@/components/domain';
import { currencyChoices, type Account, type CurrencyCode } from '@/domain';
import { testAccount } from '@/db/testing';
import { describe, expect, it } from 'vitest';

const ALL = currencyRegistry.all();
const code = (text: string) => text as CurrencyCode;
const account = (currency: string, over: Partial<Account> = {}) =>
  testAccount({ currency: code(currency), ...over });

describe('currencyChoices (S11)', () => {
  it('puts the Main Currency first, then the Accounts currencies A to Z, like the Entry editor', () => {
    const accounts = [account('USD'), account('CAD'), account('EUR')];
    expect(currencyChoices(ALL, accounts, code('USD'), code('CAD'))).toEqual(['USD', 'CAD', 'EUR']);
  });
  it('leaves out a closed Account unless it is the current one, and adds the current one', () => {
    const accounts = [account('CAD'), account('JPY', { isClosed: true })];
    expect(currencyChoices(ALL, accounts, null, null)).toEqual(['CAD']);
    expect(currencyChoices(ALL, accounts, null, code('JPY'))).toEqual(['CAD', 'JPY']);
  });
});
