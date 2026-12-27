import { totalAmountText } from '@/components/domain';
import { testAccount, testEntry, testTransfer } from '@/db/testing';
import {
  type AccountId,
  type CivilDate,
  type CurrencyCode,
  currencyInfoFor,
  type Entry,
  type EntryId,
  type MinorUnits,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { recurringBurn } from '../model/recurring-burn';
import { buildSubscriptionGroups } from '../model/subscriptions-page';

const day = (value: string) => value as CivilDate;
const code = (value: string) => value as CurrencyCode;
const amount = (value: number) => value as MinorUnits;
const TODAY = day('2026-12-12');
const burn = (entries: readonly Entry[]) =>
  recurringBurn(
    buildSubscriptionGroups(entries, {
      today: TODAY,
      main: code('CAD'),
      lookups: {
        accounts: [
          testAccount({ id: 'cash' as AccountId, name: 'Cash' }),
          testAccount({ id: 'savings' as AccountId, name: 'Savings' }),
        ],
        books: [],
        categories: [],
      },
      money: (total, currency) => totalAmountText(total, currencyInfoFor(currency), {}),
    }),
  );
const series = (id: string, over: Partial<Entry> = {}) =>
  testEntry({
    id: id as EntryId,
    title: id,
    accountId: 'cash' as AccountId,
    status: 'scheduled',
    scheduleKind: 'subscription',
    occurredOn: day('2026-12-20'),
    dueOn: day('2026-12-20'),
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: id,
    seriesOn: day('2026-12-20'),
    ...over,
  });

describe('recurringBurn', () => {
  it('has no line when nothing recurs (story 35)', () => {
    expect(burn([])).toEqual([]);
  });

  it('writes the monthly and next-12-months totals, each with its currency code (story 31)', () => {
    expect(burn([series('rent', { amount: amount(41200) })])).toEqual([
      {
        currency: 'CAD',
        monthly: '$412.00 CAD a month',
        next12: '$4,944.00 CAD in the next 12 months',
        text: '$412.00 CAD a month · $4,944.00 CAD in the next 12 months',
      },
    ]);
  });

  it('never lets an income cancel a cost (story 32)', () => {
    const lines = burn([
      series('rent', { amount: amount(41200) }),
      series('pay', { amount: amount(300000), direction: 'inflow' }),
    ]);
    expect(lines.map((line) => line.text)).toEqual([
      '$412.00 CAD a month · $4,944.00 CAD in the next 12 months',
    ]);
  });

  it('has no line for income only or for a Transfer only (stories 32, 35)', () => {
    expect(burn([series('pay', { amount: amount(300000), direction: 'inflow' })])).toEqual([]);
    const halves = testTransfer('t', 'cash' as AccountId, 'savings' as AccountId, {
      status: 'scheduled',
      scheduleKind: 'repeating',
      dueOn: day('2026-12-20'),
      occurredOn: day('2026-12-20'),
      repeatEvery: 1,
      repeatUnit: 'monthly',
      amount: amount(50000),
    });
    expect(burn(halves)).toEqual([]);
  });

  it('has no line for a currency with only a waiting Balance Correction (#714)', () => {
    expect(burn([series('count', { kind: 'balance-correction', amount: amount(5000) })])).toEqual(
      [],
    );
  });

  it('does not count a Transfer beside a real cost (story 32)', () => {
    const halves = testTransfer('t', 'cash' as AccountId, 'savings' as AccountId, {
      status: 'scheduled',
      scheduleKind: 'repeating',
      dueOn: day('2026-12-20'),
      occurredOn: day('2026-12-20'),
      repeatEvery: 1,
      repeatUnit: 'monthly',
      amount: amount(50000),
    });
    const [line] = burn([...halves, series('rent', { amount: amount(41200) })]);
    expect(line?.text).toBe('$412.00 CAD a month · $4,944.00 CAD in the next 12 months');
  });

  it('gives one line per currency, Main Currency first, never added (stories 33, 60)', () => {
    const lines = burn([
      series('usd', { currency: code('USD'), amount: amount(1000) }),
      series('cad', { amount: amount(2000) }),
    ]);
    expect(lines.map((line) => line.currency)).toEqual(['CAD', 'USD']);
    expect(lines[0]?.text).toContain('$20.00 CAD a month');
    expect(lines[1]?.text).toContain('$10.00 USD a month');
  });

  it('shows the too-large text for a figure too large to count (story 36)', () => {
    const [line] = burn([
      series('a', { amount: amount(9_000_000_000_000_000) }),
      series('b', { amount: amount(9_000_000_000_000_000) }),
    ]);
    expect(line?.text).toBe('Too large to show · Too large to show');
  });
});
