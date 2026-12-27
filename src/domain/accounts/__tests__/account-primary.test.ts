import { describe, expect, it } from 'vitest';
import type { AccountId } from '../account';
import { DEFAULT_ACCOUNT_ID } from '../account';
import {
  accountForNewEntry,
  preselectedAccountId,
  primaryAfterClose,
  primaryAfterDelete,
  primaryAfterMerge,
} from '../account-primary';
import { makeAccount } from './fixtures';

const a = makeAccount({ id: 'a' as AccountId });
const b = makeAccount({ id: 'b' as AccountId });
const d = makeAccount({ id: DEFAULT_ACCOUNT_ID, isDefault: true });

describe('preselectedAccountId', () => {
  it('prefers the open Primary', () => {
    expect(preselectedAccountId([a, b, d], b.id)).toBe(b.id);
  });
  it('falls to the open Default when Primary is closed or unset', () => {
    const closed = makeAccount({ id: 'b' as AccountId, isClosed: true });
    expect(preselectedAccountId([a, closed, d], closed.id)).toBe(d.id);
    expect(preselectedAccountId([a, d], null)).toBe(d.id);
  });
  it('falls to the first open Account, else null', () => {
    const closedDefault = makeAccount({ id: DEFAULT_ACCOUNT_ID, isDefault: true, isClosed: true });
    expect(preselectedAccountId([closedDefault, a, b], null)).toBe(a.id);
    expect(preselectedAccountId([closedDefault], null)).toBeNull();
    expect(preselectedAccountId([], null)).toBeNull();
  });
});

describe('accountForNewEntry', () => {
  it('uses a requested open Account over everything', () => {
    expect(accountForNewEntry([a, b, d], d.id, 'a')).toBe(a.id);
  });
  it('ignores a closed or unknown request', () => {
    const closed = makeAccount({ id: 'c' as AccountId, isClosed: true });
    expect(accountForNewEntry([closed, d], null, 'c')).toBe(d.id);
    expect(accountForNewEntry([d], null, 'zzz')).toBe(d.id);
    expect(accountForNewEntry([d], null, null)).toBe(d.id);
  });
});

describe('primaryAfterClose', () => {
  it('moves Primary to the Default Account when it was closed', () => {
    expect(primaryAfterClose(a, a.id)).toBe(DEFAULT_ACCOUNT_ID);
  });
  it('leaves Primary alone otherwise', () => {
    expect(primaryAfterClose(a, b.id)).toBe(b.id);
    expect(primaryAfterClose(a, null)).toBeNull();
  });
});

describe('primaryAfterDelete', () => {
  it('moves Primary to the Default Account when the deleted Account was Primary', () => {
    expect(primaryAfterDelete(a, a.id)).toBe(DEFAULT_ACCOUNT_ID);
  });
  it('leaves Primary alone otherwise', () => {
    expect(primaryAfterDelete(a, b.id)).toBe(b.id);
    expect(primaryAfterDelete(a, null)).toBeNull();
  });
});

describe('primaryAfterMerge', () => {
  it('moves Primary to the merge target when the source Account was Primary', () => {
    expect(primaryAfterMerge(a, b, a.id)).toBe(b.id);
    expect(primaryAfterMerge(a, d, a.id)).toBe(DEFAULT_ACCOUNT_ID);
  });
  it('leaves Primary alone otherwise', () => {
    expect(primaryAfterMerge(a, b, b.id)).toBe(b.id);
    expect(primaryAfterMerge(a, b, d.id)).toBe(d.id);
    expect(primaryAfterMerge(a, b, null)).toBeNull();
  });
});
