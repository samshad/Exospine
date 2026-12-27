import { describe, expect, it } from 'vitest';
import { createCurrencyRegistry, currencyChoices, type Account, type CurrencyCode } from '../..';

const made = createCurrencyRegistry([{ code: 'ABC', name: 'Abc', symbol: 'A', exponent: 2 }]);
if (!made.ok) throw new Error(made.error);
const all = made.value.all();
const code = (text: string) => text as CurrencyCode;
const account = (currency: string, isClosed = false) =>
  ({ currency: code(currency), isClosed }) as Account;

describe('currencyChoices', () => {
  it('lists the Main Currency first, then open Accounts currencies A to Z, without repeats', () => {
    const accounts = [account('USD'), account('EUR'), account('EUR'), account('CAD')];
    expect(currencyChoices(all, accounts, code('USD'), null)).toEqual(['USD', 'CAD', 'EUR']);
  });
  it('skips a closed Account currency unless it is the current one', () => {
    const accounts = [account('CAD'), account('EUR', true)];
    expect(currencyChoices(all, accounts, null, null)).toEqual(['CAD']);
    expect(currencyChoices(all, accounts, null, code('EUR'))).toEqual(['CAD', 'EUR']);
  });
  it('puts a code the registry does not know last', () => {
    expect(currencyChoices(all, [account('CAD')], null, code('ZZZ'))).toEqual(['CAD', 'ZZZ']);
  });
});
