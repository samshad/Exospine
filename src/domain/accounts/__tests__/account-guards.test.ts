import { describe, expect, it } from 'vitest';
import { parseCurrencyCode } from '../../money/currency-code';
import { DEFAULT_ACCOUNT_ID, DEFAULT_ACCOUNT_NAME, type AccountId } from '../account';
import {
  checkAccountAction,
  checkDelete,
  checkMerge,
  isOnClosedAccount,
  accountMissing,
  type AccountAction,
} from '../account-guards';
import { makeAccount } from './fixtures';

describe('Closed Account', () => {
  const refused: AccountAction[] = [
    'add-entry',
    'edit-entry',
    'move-entry-off',
    'transfer',
    'balance-correction',
    'change-attachment',
    'rename',
  ];
  it.each(refused)('refuses %s with account-closed', (action) => {
    expect(checkAccountAction(makeAccount({ isClosed: true }), action)).toEqual({
      ok: false,
      error: 'account-closed',
    });
  });
  it.each(refused)('allows %s on an open Account', (action) => {
    expect(checkAccountAction(makeAccount(), action)).toEqual({ ok: true, value: true });
  });
});

describe('closing', () => {
  it('is allowed for an ordinary open Account', () => {
    expect(checkAccountAction(makeAccount(), 'close').ok).toBe(true);
  });
  it('is refused for the Default Account', () => {
    const r = checkAccountAction(makeAccount({ isDefault: true }), 'close');
    expect(r).toEqual({ ok: false, error: 'default-account' });
  });
  it('is refused for an already Closed Account', () => {
    const r = checkAccountAction(makeAccount({ isClosed: true }), 'close');
    expect(r).toEqual({ ok: false, error: 'already-closed' });
  });
  it('is allowed for the Primary Account (ADR 0012)', () => {
    expect(checkAccountAction(makeAccount(), 'close').ok).toBe(true);
  });
});

describe('Default Account', () => {
  it('has a fixed id and name', () => {
    expect(DEFAULT_ACCOUNT_ID).toBe('default');
    expect(DEFAULT_ACCOUNT_NAME).toBe('Cash');
  });
  it('can be renamed', () => {
    const a = makeAccount({ id: DEFAULT_ACCOUNT_ID, isDefault: true });
    expect(checkAccountAction(a, 'rename').ok).toBe(true);
  });
});

describe('checkMerge', () => {
  const a = makeAccount({ id: 'a' as AccountId });
  const b = makeAccount({ id: 'b' as AccountId });
  const eur = parseCurrencyCode('EUR');
  if (!eur.ok) throw new Error('fixture');
  const fail = (e: string) => ({ ok: false, error: e });
  it('allows two open Accounts of one currency', () => {
    expect(checkMerge(a, b).ok).toBe(true);
  });
  it('refuses the same Account', () => {
    expect(checkMerge(a, a)).toEqual(fail('same-account'));
  });
  it('refuses a Closed Account on either side', () => {
    const c = makeAccount({ id: 'c' as AccountId, isClosed: true });
    expect(checkMerge(c, b)).toEqual(fail('account-closed'));
    expect(checkMerge(a, c)).toEqual(fail('account-closed'));
  });
  it('refuses a currency mismatch', () => {
    const e = makeAccount({ id: 'e' as AccountId, currency: eur.value });
    expect(checkMerge(a, e)).toEqual(fail('currency-differs'));
  });
  it('refuses the Default Account as source but allows it as target', () => {
    const d = makeAccount({ id: 'd' as AccountId, isDefault: true });
    expect(checkMerge(d, a)).toEqual(fail('default-account'));
    expect(checkMerge(a, d).ok).toBe(true);
  });
});

describe('checkDelete', () => {
  it('allows an unused open Account', () => {
    expect(checkDelete(makeAccount(), 0).ok).toBe(true);
  });
  it('refuses closed, Default and used Accounts', () => {
    expect(checkDelete(makeAccount({ isClosed: true }), 0)).toEqual({
      ok: false,
      error: 'account-closed',
    });
    expect(checkDelete(makeAccount({ isDefault: true }), 0)).toEqual({
      ok: false,
      error: 'default-account',
    });
    expect(checkDelete(makeAccount(), 2)).toEqual({ ok: false, error: 'in-use' });
  });
});

describe('isOnClosedAccount', () => {
  it('is true only for an Entry on a Closed Account', () => {
    expect(isOnClosedAccount({ accountId: 'acc1' }, [makeAccount({ isClosed: true })])).toBe(true);
    expect(isOnClosedAccount({ accountId: 'acc1' }, [makeAccount()])).toBe(false);
  });

  it('counts a missing or absent Account as not closed', () => {
    expect(isOnClosedAccount({ accountId: 'gone' }, [makeAccount({ isClosed: true })])).toBe(false);
    expect(isOnClosedAccount({ accountId: null }, [makeAccount({ isClosed: true })])).toBe(false);
  });
});

describe('accountMissing', () => {
  it("is true when the stored Entry's Account is not among the Accounts", () => {
    expect(accountMissing({ accountId: 'gone' }, [makeAccount()])).toBe(true);
  });
  it('is false when the Account exists, even Closed', () => {
    expect(accountMissing({ accountId: 'acc1' }, [makeAccount({ isClosed: true })])).toBe(false);
  });
  it('is false for a new Entry or before the Accounts load', () => {
    expect(accountMissing(null, [makeAccount()])).toBe(false);
    expect(accountMissing({ accountId: 'gone' }, undefined)).toBe(false);
  });
});
