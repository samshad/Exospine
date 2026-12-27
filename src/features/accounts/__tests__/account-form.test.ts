import type { Account, AccountId, CivilDate, CurrencyCode } from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildAccount, type AccountForm } from '../model/account-form';

function acct(id: string, name: string, currency: string, closed = false): Account {
  return {
    id: id as AccountId,
    name,
    type: 'checking',
    last4: null,
    currency: currency as CurrencyCode,
    defaultBookId: null,
    colour: null,
    sortOrder: 1,
    isDefault: false,
    isClosed: closed,
  };
}

const FORM: AccountForm = {
  name: ' Visa ',
  type: 'credit-card',
  last4: '',
  currency: 'cad',
  defaultBookId: null,
  colour: null,
  balanceText: '',
  negative: null,
  asOf: '2026-12-12' as CivilDate,
};
const OTHERS = [acct('a', 'Visa', 'CAD'), acct('b', 'Amex', 'CAD'), acct('c', 'Visa', 'USD', true)];

describe('buildAccount', () => {
  it('trims, upper-cases the currency and flags an open duplicate when adding', () => {
    const built = buildAccount(FORM, { accounts: OTHERS, stored: null, newId: 'n1' });
    expect(built.ok && built.account.name).toBe('Visa');
    expect(built.ok && built.account.currency).toBe('CAD');
    expect(built.ok && built.duplicate?.id).toBe('a');
  });

  it('checks a duplicate when editing only if the name or currency changed', () => {
    const stored = acct('b', 'Amex', 'CAD');
    const same = buildAccount({ ...FORM, name: 'Amex' }, { accounts: OTHERS, stored, newId: 'x' });
    expect(same.ok && same.duplicate).toBeNull();
    const renamed = buildAccount(FORM, { accounts: OTHERS, stored, newId: 'x' });
    expect(renamed.ok && renamed.duplicate?.id).toBe('a');
  });

  it('reports field errors', () => {
    const built = buildAccount(
      { ...FORM, name: ' ', last4: '12' },
      { accounts: [], stored: null, newId: 'n' },
    );
    expect(built).toEqual({
      ok: false,
      errors: {
        name: 'Enter a name for the account.',
        last4: 'Enter the last 4 digits, or leave it empty.',
      },
    });
  });
});
