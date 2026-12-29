// @vitest-environment node
import {
  ALL_BOOKS_SCOPE,
  type CivilDate,
  currencyLookup,
  EMPTY_FILTER,
  type EntryFilter,
  type EntryFilterContext,
  entryMatchesFilter,
  type EntryFilterType,
  type EntryStatus,
  registryWithFallback,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { sqlContext } from '../hooks/use-filtered-entries';
import { listFilteredEntriesForExport } from '../repositories/csv-export-repository';
import { listFilteredKeys, listFilteredPage } from '../repositories/filtered-entries';
import { CASH, openDataset, ROWS, rowKeys, SECOND } from './status-filter-dataset';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const MATCH: EntryFilterContext = {
  accounts: new Map([CASH, SECOND].map((a) => [a.id, a])),
  categories: new Map(),
  scope: ALL_BOOKS_SCOPE,
  budgets: [],
  terms: [],
  bounds: new Map(),
  info: currencyLookup(registryWithFallback([])),
  partner: (e) =>
    ROWS.find((o) => e.transferGroup === o.transferGroup && o.id !== e.id && !!e.transferGroup) ??
    null,
};

const PAID = ['loan-row', 'paid-rep', 'paid-sub', 'paid-up', 'plain', 'tr'];
const WAITING = ['inst', 'move', 'wait-rep', 'wait-sub', 'wait-up'];
const SKIPPED = ['skip-rep', 'skip-sub', 'skip-up'];

type Case = [string, readonly EntryStatus[], readonly EntryFilterType[], readonly string[]];
const CASES: Case[] = [
  ['no status', [], [], PAID],
  ['Paid', ['posted'], [], PAID],
  ['Not paid', ['scheduled'], [], WAITING],
  ['Skipped', ['skipped'], [], SKIPPED],
  ['Paid + Not paid', ['posted', 'scheduled'], [], [...PAID, ...WAITING]],
  ['Paid + Skipped', ['posted', 'skipped'], [], [...PAID, ...SKIPPED]],
  ['Not paid + Skipped', ['scheduled', 'skipped'], [], [...WAITING, ...SKIPPED]],
  ['Upcoming', [], ['upcoming'], ['paid-up']],
  ['Repeating', [], ['repeating'], ['paid-rep']],
  ['Subscription', [], ['subscription'], ['paid-sub']],
  ['Normal', [], ['normal'], ['plain']],
  ['Transfer', [], ['transfer'], ['tr']],
  ['Upcoming + Normal', [], ['upcoming', 'normal'], ['paid-up', 'plain']],
  ['Repeating + Normal', [], ['repeating', 'normal'], ['paid-rep', 'plain']],
  ['Subscription + Normal', [], ['subscription', 'normal'], ['paid-sub', 'plain']],
  ['Upcoming + Transfer', [], ['upcoming', 'transfer'], ['paid-up', 'tr']],
  ['Repeating + Transfer', [], ['repeating', 'transfer'], ['paid-rep', 'tr']],
  ['Subscription + Transfer', [], ['subscription', 'transfer'], ['paid-sub', 'tr']],
  ['Not paid, Upcoming', ['scheduled'], ['upcoming'], ['move', 'wait-up']],
  ['Not paid, Repeating', ['scheduled'], ['repeating'], ['inst', 'wait-rep']],
  ['Not paid, Subscription', ['scheduled'], ['subscription'], ['wait-sub']],
  ['Not paid, Transfer', ['scheduled'], ['transfer'], ['move']],
  ['Not paid, Loan', ['scheduled'], ['loan'], ['inst']],
  ['Not paid, Normal', ['scheduled'], ['normal'], []],
  ['Skipped, Subscription', ['skipped'], ['subscription'], ['skip-sub']],
  ['Paid, Subscription', ['posted'], ['subscription'], ['paid-sub']],
  [
    'Not paid + Skipped, Upcoming',
    ['scheduled', 'skipped'],
    ['upcoming'],
    ['move', 'skip-up', 'wait-up'],
  ],
];

const of = (over: Partial<EntryFilter>): EntryFilter => ({ ...EMPTY_FILTER, ...over });

describe('paid status and schedule types (#384 rules 1-3, 9)', () => {
  it.each(CASES)('%s', async (_name, statuses, types, expected) => {
    client = await openDataset();
    const filter = of({ statuses, types });
    const ctx = await sqlContext(client, ALL_BOOKS_SCOPE);
    const want = [...expected].sort();

    // The matcher narrows by the statuses chosen; with none, its caller hands it paid rows only.
    const handed = ROWS.filter((e) => statuses.length > 0 || e.status === 'posted');
    expect(rowKeys(handed.filter((e) => entryMatchesFilter(e, filter, MATCH)))).toEqual(want);
    const page = await listFilteredPage(client, filter, ctx, null);
    expect(rowKeys(page.entries)).toEqual(want);
    expect(rowKeys(await listFilteredKeys(client, filter, ctx))).toEqual(want);
    const exported = await listFilteredEntriesForExport(client, filter, ctx);
    expect(rowKeys(exported.map((r) => r.entry))).toEqual(want);
  });
});

describe('dates and order use the date the Entry happens, not its Due date (#384 rule 6)', () => {
  const statuses: readonly EntryStatus[] = ['posted', 'scheduled'];
  const listed = async (over: Partial<EntryFilter>) => {
    const ctx = await sqlContext(client, ALL_BOOKS_SCOPE);
    const page = await listFilteredPage(client, of(over), ctx, null);
    return [...new Set(page.entries.map((e) => e.transferGroup ?? e.id))];
  };

  it('sorts newest and oldest first by that date', async () => {
    client = await openDataset();
    const newest = ['tr', 'loan-row', 'inst', 'move', 'wait-sub', 'wait-rep', 'wait-up'];
    const older = ['paid-sub', 'paid-rep', 'paid-up', 'plain'];
    expect(await listed({ statuses })).toEqual([...newest, ...older]);
    expect(await listed({ statuses, sort: 'oldest' })).toEqual([...newest, ...older].reverse());
  });

  it('bounds the range by that date', async () => {
    client = await openDataset();
    const day = (text: string) => text as CivilDate;
    const fifth = { from: day('2026-12-05'), to: day('2026-12-05') };
    expect(await listed({ statuses: ['scheduled'], ...fifth })).toEqual(['wait-up']);
    const dueWeek = { from: day('2026-12-20'), to: day('2026-12-31') };
    expect(await listed({ statuses: ['scheduled'], ...dueWeek })).toEqual([]);
  });
});
