import { describe, expect, it } from 'vitest';
import type { AccountId } from '../account';
import { accountNameKey, findDuplicateAccount } from '../account-duplicate';
import { makeAccount } from './fixtures';

const a = makeAccount({ id: 'a' as AccountId, name: 'Visa' });
const draft = { name: '  visa ', currency: 'usd' };

describe('findDuplicateAccount', () => {
  it('matches an open Account ignoring case and outer spaces', () => {
    expect(findDuplicateAccount(draft, [a], null)).toBe(a);
  });
  it('ignores a different currency', () => {
    expect(findDuplicateAccount({ ...draft, currency: 'EUR' }, [a], null)).toBeNull();
  });
  it('ignores Closed Accounts and the Account being edited', () => {
    expect(findDuplicateAccount(draft, [{ ...a, isClosed: true }], null)).toBeNull();
    expect(findDuplicateAccount(draft, [a], a.id)).toBeNull();
  });
});

describe('accountNameKey', () => {
  it('ignores case and outer spaces', () => {
    expect(accountNameKey('  ViSa ')).toBe(accountNameKey('visa'));
    expect(accountNameKey('Visa')).not.toBe(accountNameKey('Visa 2'));
  });
});
