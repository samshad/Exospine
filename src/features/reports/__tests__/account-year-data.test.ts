import { type Account, type AccountId, type CivilDate, DEFAULT_ACCOUNT_ID } from '@/domain';
import { testAccount } from '@/db/testing';
import { describe, expect, it } from 'vitest';

import {
  chosenAccount,
  isAccountYearSession,
  isEmptyAccountYearSession,
  parseYearParam,
} from '../model/account-year-data';

const TODAY = '2026-12-12' as CivilDate;
const CASH: Account = testAccount({ id: DEFAULT_ACCOUNT_ID, name: 'Cash' });
const OTHER: Account = testAccount({ id: 'acc-2' as AccountId, name: 'Other' });

describe('parseYearParam', () => {
  it('takes a whole number of up to four digits and otherwise this year', () => {
    expect(parseYearParam('2024', TODAY)).toBe(2024);
    expect(parseYearParam('0', TODAY)).toBe(0);
    expect(parseYearParam('9999', TODAY)).toBe(9999);
    for (const raw of [null, '', '-5', '2.5', '12345', 'abc', '20 24']) {
      expect(parseYearParam(raw, TODAY)).toBe(2026);
    }
  });
});

describe('chosenAccount', () => {
  const accounts = [CASH, OTHER];
  const base = { accounts, preselected: DEFAULT_ACCOUNT_ID, queryId: null };

  it('prefers the route id, then a known query id, then the preselected Account', () => {
    expect(chosenAccount({ ...base, routeId: 'acc-2' })).toEqual({ id: 'acc-2', missing: false });
    expect(chosenAccount({ ...base, routeId: undefined, queryId: 'acc-2' }).id).toBe('acc-2');
    expect(chosenAccount({ ...base, routeId: undefined, queryId: 'gone' }).id).toBe(
      DEFAULT_ACCOUNT_ID,
    );
    expect(chosenAccount({ ...base, routeId: undefined }).id).toBe(DEFAULT_ACCOUNT_ID);
  });

  it('falls back to the first Account of the list when none is open', () => {
    const closed = { ...base, preselected: null, routeId: undefined };
    expect(chosenAccount(closed)).toEqual({ id: DEFAULT_ACCOUNT_ID, missing: false });
    expect(chosenAccount({ ...closed, queryId: 'acc-2' }).id).toBe('acc-2');
    expect(chosenAccount({ ...closed, accounts: [] }).id).toBeNull();
    expect(chosenAccount({ ...closed, accounts: undefined }).id).toBeNull();
  });

  it('marks an unknown route id missing only once the Accounts are known', () => {
    expect(chosenAccount({ ...base, routeId: 'nope' })).toEqual({ id: null, missing: true });
    expect(chosenAccount({ ...base, routeId: 'nope', accounts: undefined }).missing).toBe(false);
  });
});

describe('the session', () => {
  it('accepts the two chart views and counts the curve as empty', () => {
    expect(isAccountYearSession({ chart: 'curve' })).toBe(true);
    expect(isAccountYearSession({ chart: 'trajectory' })).toBe(true);
    expect(isAccountYearSession({ chart: 'pie' })).toBe(false);
    expect(isAccountYearSession(null)).toBe(false);
    expect(isEmptyAccountYearSession({ chart: 'curve' })).toBe(true);
    expect(isEmptyAccountYearSession({ chart: 'trajectory' })).toBe(false);
  });
});
