import { testEntry } from '@/db/testing';
import {
  type AccountPeriodTotals,
  type BreakdownRow,
  type Category,
  type CivilDate,
  type CurrencyCode,
  type EntryId,
  type MinorUnits,
  type SummaryPart,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildAccountDayGroups } from '../model/account-details-entries';
import { accountDetailsTooLarge } from '../model/account-details-too-large';

const CAD = 'CAD' as CurrencyCode;
const TODAY = '2026-12-12' as CivilDate;
const fine: AccountPeriodTotals = {
  income: 1,
  expense: 1,
  net: 0,
  correctionsIn: 0,
  correctionsOut: 0,
};
const row = (amount: BreakdownRow['amount']): BreakdownRow => ({
  category: { id: 'food' } as Category,
  amount,
  percent: 100,
});
const BIG = 9_000_000_000_000_000 as MinorUnits;
const bigDay = buildAccountDayGroups(
  ['a', 'b'].map((id) =>
    testEntry({
      id: id as EntryId,
      occurredOn: TODAY,
      direction: 'inflow',
      amount: BIG,
      currency: CAD,
    }),
  ),
  TODAY,
  CAD,
  false,
);

describe('accountDetailsTooLarge', () => {
  const none = { balance: 5, totals: fine, rows: [row(5)], dayGroups: [] };

  it('finds a too-large balance, period total, breakdown row or day Net', () => {
    expect(accountDetailsTooLarge(none)).toBe(false);
    expect(accountDetailsTooLarge({ balance: 0, totals: null, rows: null, dayGroups: null })).toBe(
      false,
    );
    expect(accountDetailsTooLarge({ ...none, balance: 'too-large' })).toBe(true);
    expect(accountDetailsTooLarge({ ...none, totals: { ...fine, net: 'too-large' } })).toBe(true);
    expect(
      accountDetailsTooLarge({ ...none, totals: { ...fine, correctionsIn: 'too-large' } }),
    ).toBe(true);
    const tax = [{ label: 'Tax payments', value: 'too-large', plusSign: false, spending: true }];
    expect(
      accountDetailsTooLarge({ ...none, totals: { ...fine, tax: tax as SummaryPart[] } }),
    ).toBe(true);
    expect(accountDetailsTooLarge({ ...none, rows: [row(5), row('too-large')] })).toBe(true);
    expect(bigDay[0]?.net).toBe('too-large');
    expect(accountDetailsTooLarge({ ...none, dayGroups: bigDay })).toBe(true);
  });
});
