// @vitest-environment node
import {
  ALL_BOOKS_SCOPE,
  EMPTY_FILTER,
  type EntryFilter,
  type EntryFilterType,
  type EntryStatus,
  filteredTotals,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { sqlContext } from '../hooks/use-filtered-entries';
import {
  filteredDayTotalGroups,
  filteredMonthTotalGroups,
  filteredTotalGroups,
} from '../repositories/filtered-totals';
import { openDataset } from './status-filter-dataset';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

type Case = [string, readonly EntryStatus[], readonly EntryFilterType[], number | null];
// 1 + 2 + 3 + 4 dollars of paid bills and purchases, plus the 13 dollar Loan payment.
const CASES: Case[] = [
  ['no status', [], [], 2300],
  ['Paid', ['posted'], [], 2300],
  ['Paid + Not paid', ['posted', 'scheduled'], [], 2300],
  ['Paid + Skipped', ['posted', 'skipped'], [], 2300],
  ['Not paid', ['scheduled'], [], null],
  ['Skipped', ['skipped'], [], null],
  ['Not paid + Skipped', ['scheduled', 'skipped'], [], null],
  ['Paid, Subscription', ['posted'], ['subscription'], 400],
  ['Paid + Not paid, Subscription', ['posted', 'scheduled'], ['subscription'], 400],
  ['Not paid, Subscription', ['scheduled'], ['subscription'], null],
];

describe('totals stay Posted only (#384 rule 5)', () => {
  it.each(CASES)('%s: whole, by day and by month', async (_name, statuses, types, expense) => {
    client = await openDataset();
    const filter: EntryFilter = { ...EMPTY_FILTER, statuses, types };
    const ctx = await sqlContext(client, ALL_BOOKS_SCOPE);
    const whole = await filteredTotalGroups(client, filter, ctx);
    const days = await filteredDayTotalGroups(client, filter, ctx);
    const months = await filteredMonthTotalGroups(client, filter, ctx);
    if (expense === null) {
      expect({ whole, days, months }).toEqual({ whole: [], days: [], months: [] });
      return;
    }
    expect(filteredTotals(whole)).toMatchObject([{ income: 0, expense, net: -expense }]);
    expect(filteredTotals(days)).toMatchObject([{ expense }]);
    expect(filteredTotals(months)).toMatchObject([{ expense }]);
  });

  it('lists a day total for paid days only', async () => {
    client = await openDataset();
    const ctx = await sqlContext(client, ALL_BOOKS_SCOPE);
    const both: EntryFilter = { ...EMPTY_FILTER, statuses: ['posted', 'scheduled'] };
    const days = await filteredDayTotalGroups(client, both, ctx);
    // 15 Dec holds the paid Transfer.
    const paidDays = ['01', '02', '03', '04', '14', '15'].map((d) => `2026-12-${d}`);
    const text = JSON.stringify(days);
    const found = [...new Set(text.match(/2026-12-\d\d/g) ?? [])].sort();
    expect(found).toEqual(paidDays);
  });
});
