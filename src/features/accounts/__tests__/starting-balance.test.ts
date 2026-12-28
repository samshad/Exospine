import { currencyRegistry } from '@/components/domain';
import type { Account, AccountId, CivilDate, CurrencyCode, EntryId, UtcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  type BalanceFields,
  checkBalance,
  isNegative,
  startingEntry,
} from '../model/starting-balance';

const CAD = (() => {
  const found = currencyRegistry.find('CAD' as CurrencyCode);
  if (!found.ok) throw new Error('CAD missing');
  return found.value;
})();
const TODAY = '2026-12-12' as CivilDate;
const FIELDS: BalanceFields = {
  currency: 'CAD',
  type: 'checking',
  balanceText: '12.50',
  negative: null,
  asOf: TODAY,
};

describe('isNegative', () => {
  it('follows the type until the switch is touched', () => {
    expect(isNegative({ negative: null, type: 'credit-card' })).toBe(true);
    expect(isNegative({ negative: null, type: 'savings' })).toBe(false);
    expect(isNegative({ negative: false, type: 'credit-card' })).toBe(false);
    expect(isNegative({ negative: true, type: 'savings' })).toBe(true);
  });
});

describe('checkBalance', () => {
  it('signs the amount and returns Minor Units', () => {
    expect(checkBalance(FIELDS, CAD, TODAY)).toEqual({ ok: true, counted: 1250 });
    expect(checkBalance({ ...FIELDS, type: 'credit-card' }, CAD, TODAY)).toEqual({
      ok: true,
      counted: -1250,
    });
  });

  it('points a typed minus to the switch', () => {
    expect(checkBalance({ ...FIELDS, balanceText: '-500' }, CAD, TODAY)).toEqual({
      ok: false,
      errors: { balance: 'Type the amount without a minus sign and turn on Negative amount.' },
    });
  });

  it('records nothing for an empty or zero balance, whatever the date', () => {
    const future = '2027-01-01' as CivilDate;
    expect(checkBalance({ ...FIELDS, balanceText: ' ' }, CAD, TODAY)).toEqual({
      ok: true,
      counted: null,
    });
    expect(checkBalance({ ...FIELDS, balanceText: '0', asOf: future }, CAD, TODAY)).toEqual({
      ok: true,
      counted: null,
    });
  });

  it('refuses a future date and a bad amount', () => {
    const future = checkBalance({ ...FIELDS, asOf: '2026-12-13' as CivilDate }, CAD, TODAY);
    expect(!future.ok && future.errors.asOf).toBe("A counted balance can't be in the future.");
    const bad = checkBalance({ ...FIELDS, balanceText: '1.234' }, CAD, TODAY);
    expect(!bad.ok && bad.errors.balance).toBe('CAD amounts can have at most 2 decimals');
  });
});

describe('startingEntry', () => {
  const account = {
    id: 'a' as AccountId,
    currency: 'CAD' as CurrencyCode,
    defaultBookId: null,
    isClosed: false,
  } as Account;
  const ids = { id: 'e1' as EntryId, now: 1 as UtcMillis, today: TODAY };

  it('builds an inflow or outflow Balance Correction', () => {
    const owed = startingEntry(account, -1250, TODAY, ids);
    expect(owed).toMatchObject({ kind: 'balance-correction', direction: 'outflow', amount: 1250 });
    expect(startingEntry(account, 700, TODAY, ids)?.direction).toBe('inflow');
    expect(startingEntry(account, null, TODAY, ids)).toBeNull();
  });
});
