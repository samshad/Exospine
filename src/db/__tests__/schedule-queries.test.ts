// @vitest-environment node
import type { AccountId, BookScope, CivilDate, Entry, ScheduleKind } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  listMonthRows,
  listWaitingEntries,
  type WaitingQuery,
} from '../repositories/schedule-queries';
import { upcoming } from './schedule-fixtures';
import { BIZ, made, openLedger, transferHalves } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const day = (value: string) => value as CivilDate;
const ALL: BookScope = { kind: 'all' };
const ANY: WaitingQuery = { scope: ALL, dueBy: null, kinds: null, accountId: null };
const ids = (rows: Entry[]) => rows.map((r) => r.id);

describe('listWaitingEntries', () => {
  it('lists only waiting Entries, ordered by Due date, occurred date, then id', async () => {
    client = await openLedger([
      upcoming('c', '2026-12-10'),
      upcoming('b', '2026-12-10'),
      upcoming('a', '2026-12-12'),
      upcoming('early', '2026-12-12', { occurredOn: day('2026-12-01') }),
      made('paid', '2026-12-10'),
      made('skipped', '2026-12-10', { status: 'skipped' }),
    ]);
    expect(ids(await listWaitingEntries(client, ANY))).toEqual(['b', 'c', 'early', 'a']);
  });

  it('keeps only Entries due on or before the day, the whole day included', async () => {
    client = await openLedger([
      upcoming('over', '2026-12-09'),
      upcoming('today', '2026-12-10'),
      upcoming('later', '2026-12-11'),
    ]);
    const rows = await listWaitingEntries(client, { ...ANY, dueBy: day('2026-12-10') });
    expect(ids(rows)).toEqual(['over', 'today']);
  });

  it('narrows to the kinds and to the Account', async () => {
    const kind = (id: string, scheduleKind: ScheduleKind, account: string) =>
      upcoming(id, '2026-12-10', { scheduleKind, accountId: account as AccountId });
    client = await openLedger([
      kind('up', 'upcoming', 'default'),
      kind('rep', 'repeating', 'default'),
      kind('sub', 'subscription', 'other'),
    ]);
    const kinds = await listWaitingEntries(client, { ...ANY, kinds: ['upcoming', 'repeating'] });
    expect(ids(kinds)).toEqual(['rep', 'up']);
    const account = await listWaitingEntries(client, { ...ANY, accountId: 'other' as AccountId });
    expect(ids(account)).toEqual(['sub']);
    expect(await listWaitingEntries(client, { ...ANY, kinds: [] })).toEqual([]);
  });

  it('follows the Book scope', async () => {
    client = await openLedger([
      upcoming('home', '2026-12-10'),
      upcoming('work', '2026-12-10', { bookId: BIZ }),
    ]);
    const one = await listWaitingEntries(client, { ...ANY, scope: { kind: 'one', bookId: BIZ } });
    expect(ids(one)).toEqual(['work']);
    const rest = await listWaitingEntries(client, {
      ...ANY,
      scope: { kind: 'all-except', bookId: BIZ },
    });
    expect(ids(rest)).toEqual(['home']);
    expect(ids(await listWaitingEntries(client, ANY))).toEqual(['home', 'work']);
  });

  it('returns both halves of a Transfer when only one half matches', async () => {
    const [out, back] = transferHalves('g', '2026-12-10', {
      status: 'scheduled',
      scheduleKind: 'upcoming',
      dueOn: day('2026-12-10'),
    });
    if (out === undefined || back === undefined) throw new Error('fixture');
    client = await openLedger([
      { ...out, accountId: 'default' as AccountId },
      { ...back, accountId: 'other' as AccountId, bookId: BIZ },
    ]);
    const byAccount = await listWaitingEntries(client, { ...ANY, accountId: 'other' as AccountId });
    expect(ids(byAccount)).toEqual(['g-in', 'g-out']);
    const byScope = await listWaitingEntries(client, {
      ...ANY,
      scope: { kind: 'one', bookId: BIZ },
    });
    expect(ids(byScope)).toEqual(['g-in', 'g-out']);
  });

  it('never pulls in the Posted half of a Transfer whose other half waits', async () => {
    const [out, back] = transferHalves('g', '2026-12-10');
    if (out === undefined || back === undefined) throw new Error('fixture');
    client = await openLedger([
      { ...out, status: 'scheduled', scheduleKind: 'upcoming', dueOn: day('2026-12-10') },
      back,
    ]);
    const rows = await listWaitingEntries(client, { ...ANY, accountId: out.accountId });
    expect(ids(rows)).toEqual(['g-out']);
  });
});

describe('listMonthRows', () => {
  it('lists Posted and Skipped rows in the range by date then id, never waiting ones', async () => {
    client = await openLedger([
      made('last', '2026-12-31', { status: 'skipped' }),
      made('mid-b', '2026-12-05'),
      made('mid-a', '2026-12-05'),
      made('first', '2026-12-01'),
      made('before', '2026-11-30'),
      made('after', '2027-01-01'),
      upcoming('wait', '2026-12-15'),
    ]);
    const rows = await listMonthRows(
      client,
      { from: day('2026-12-01'), to: day('2026-12-31') },
      ALL,
    );
    expect(ids(rows)).toEqual(['first', 'mid-a', 'mid-b', 'last']);
  });

  it('follows the Book scope', async () => {
    client = await openLedger([
      made('home', '2026-12-05'),
      made('work', '2026-12-05', { bookId: BIZ }),
    ]);
    const range = { from: day('2026-12-01'), to: day('2026-12-31') };
    expect(ids(await listMonthRows(client, range, { kind: 'one', bookId: BIZ }))).toEqual(['work']);
    expect(ids(await listMonthRows(client, range, { kind: 'all-except', bookId: BIZ }))).toEqual([
      'home',
    ]);
  });
});
