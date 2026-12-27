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

import {
  buildSubscriptionGroups,
  hasDueSeries,
  type SubscriptionsContext,
} from '../model/subscriptions-page';

const day = (value: string) => value as CivilDate;
const code = (value: string) => value as CurrencyCode;
const TODAY = day('2026-12-12');
const ctx = (main: string | null = 'CAD'): SubscriptionsContext => ({
  today: TODAY,
  main: main === null ? null : code(main),
  lookups: {
    accounts: [testAccount({ id: 'cash' as AccountId, name: 'Cash' })],
    books: [],
    categories: [],
  },
  money: (amount, currency) => totalAmountText(amount, currencyInfoFor(currency), {}),
});
const series = (id: string, dueOn: string, over: Partial<Entry> = {}) =>
  testEntry({
    id: id as EntryId,
    title: id,
    accountId: 'cash' as AccountId,
    status: 'scheduled',
    scheduleKind: 'subscription',
    occurredOn: day(dueOn),
    dueOn: day(dueOn),
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: id,
    seriesOn: day(dueOn),
    ...over,
  });
const build = (entries: readonly Entry[], main: string | null = 'CAD') =>
  buildSubscriptionGroups(entries, ctx(main));
const amount = (value: number) => value as MinorUnits;

describe('buildSubscriptionGroups', () => {
  it('groups by currency, Main Currency first, heaviest monthly cost first (story 91)', () => {
    const groups = build(
      [
        series('light', '2026-12-20', { amount: amount(500) }),
        series('usd', '2026-12-20', { currency: code('USD'), amount: amount(900000) }),
        series('heavy', '2026-12-20', { amount: amount(5000) }),
        // Weekly 1000 is 4333 a month, heavier than a monthly 4000.
        series('weekly', '2026-12-20', { amount: amount(1000), repeatUnit: 'weekly' }),
        series('monthly', '2026-12-20', { amount: amount(4000) }),
      ],
      'CAD',
    );
    expect(groups.map((g) => g.currency)).toEqual(['CAD', 'USD']);
    expect(groups[0]?.costs.map((c) => c.item.entry.id)).toEqual([
      'heavy',
      'weekly',
      'monthly',
      'light',
    ]);
    // The Main Currency leads even when another code sorts first.
    expect(
      build(
        [series('a', '2026-12-20'), series('u', '2026-12-20', { currency: code('USD') })],
        'USD',
      ).map((g) => g.currency),
    ).toEqual(['USD', 'CAD']);
  });

  it('totals the monthly cost and the real dates of the next 12 months (stories 92, 94)', () => {
    const [group] = build([
      // Dec 20 2026 to Nov 20 2027: 12 dates.
      series('rent', '2026-12-20', { amount: amount(100000) }),
      // Ends Feb 28: Dec 20, Jan 20, Feb 20 only.
      series('course', '2026-12-20', { amount: amount(10000), repeatEndOn: day('2027-02-28') }),
      // Jan 31 steps to Feb 28 and back to Mar 31: still 12 dates in the window.
      series('eom', '2026-12-31', { amount: amount(1000), seriesDay: 31 }),
    ]);
    expect(group?.monthlyText).toBe('$1,110.00 CAD a month');
    expect(group?.next12Text).toBe('$12,420.00 CAD in the next 12 months');
  });

  it('counts a past stored occurrence for nothing, and each real date after it once (story 94)', () => {
    const [group] = build([series('phone', '2026-12-01', { amount: amount(4000) })]);
    // Jan 1 to Dec 1, 2027 inside Dec 12, 2026 to Dec 11, 2027: 12 dates.
    expect(group?.next12Text).toBe('$480.00 CAD in the next 12 months');
  });

  it('keeps income and a Transfer out of the headline totals (story 100)', () => {
    const [out, into] = testTransfer('t', 'cash' as AccountId, 'other' as AccountId, {
      status: 'scheduled',
      scheduleKind: 'repeating',
      dueOn: day('2026-12-20'),
      repeatEvery: 1,
      repeatUnit: 'monthly',
      seriesOn: day('2026-12-20'),
      amount: amount(50000),
    });
    const [group] = build([
      series('rent', '2026-12-20', { amount: amount(100000) }),
      series('pay', '2026-12-20', { amount: amount(300000), direction: 'inflow' }),
      out,
      into,
    ]);
    expect(group?.monthlyText).toBe('$1,000.00 CAD a month');
    expect(group?.incomeText).toBe('$3,000.00 CAD a month');
    expect(group?.income.map((i) => i.item.entry.id)).toEqual(['pay']);
    expect(group?.costs.map((c) => c.item.entry.id)).toEqual(['rent', 't-out']);
  });

  it('lists a waiting Balance Correction under costs without counting it (#714)', () => {
    const [group] = build([
      series('rent', '2026-12-20', { amount: amount(120000) }),
      series('count', '2026-12-20', { amount: amount(5000), kind: 'balance-correction' }),
    ]);
    expect(group?.costs.map((c) => c.item.entry.id)).toEqual(['rent', 'count']);
    expect(group?.monthlyText).toBe('$1,200.00 CAD a month');
  });

  it('gives one row its repeat, monthly figure, next due date and whether it is due (stories 95, 96)', () => {
    const [group] = build([
      series('due', '2026-12-12', { amount: amount(1000), repeatEvery: 2, repeatUnit: 'weekly' }),
      series('later', '2026-12-13'),
    ]);
    const due = group?.costs.find((c) => c.item.entry.id === 'due');
    expect(due).toMatchObject({
      repeatText: 'Every 2 weeks',
      monthlyText: '$21.67 CAD a month',
      nextDueText: 'Next due Dec 12, 2026',
      due: true,
    });
    expect(group?.costs.find((c) => c.item.entry.id === 'later')?.due).toBe(false);
  });

  it('says only the too-large text for a total too large to count (story 99)', () => {
    const [group] = build([
      series('a', '2026-12-20', { amount: amount(9_000_000_000_000_000) }),
      series('b', '2026-12-20', { amount: amount(9_000_000_000_000_000) }),
    ]);
    expect(group?.monthlyText).toBe('Too large to show');
    expect(group?.next12Text).toBe('Too large to show');
  });

  it('hasDueSeries is true only when a row is due today or earlier (story 97)', () => {
    expect(hasDueSeries(build([series('later', '2026-12-20')]))).toBe(false);
    expect(hasDueSeries(build([series('now', '2026-12-12')]))).toBe(true);
    expect(hasDueSeries(build([]))).toBe(false);
    const correction = series('c', '2026-12-12', { kind: 'balance-correction' });
    expect(hasDueSeries(build([correction]))).toBe(false);
    expect(hasDueSeries(build([correction, series('now', '2026-12-12')]))).toBe(true);
  });
});
