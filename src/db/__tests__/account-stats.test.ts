// @vitest-environment node
import {
  type AccountId,
  type CivilDate,
  type CurrencyCode,
  type Entry,
  type EntryId,
  type MinorUnits,
  periodOf,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  getAccountBalanceOn,
  listAccountPeriodEntries,
  listAccountSummaries,
} from '../repositories/account-stats-repository';
import { migrate } from '../schema/migrate';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { entrySeed, firstRunSeed } from '../testing/seeds';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const cash = 'acc-cash' as AccountId;
const other = 'acc-other' as AccountId;
const day = (d: string) => d as CivilDate;
const e = (id: string, o: Partial<Entry>) =>
  testEntry({ id: id as EntryId, accountId: cash, ...o });

const seed = async (entries: Entry[]) => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction(firstRunSeed('CAD' as CurrencyCode));
  await client.transaction(entrySeed(entries));
};

const ledger = (): Entry[] => [
  e('a', { direction: 'inflow', amount: 10000 as MinorUnits, occurredOn: day('2026-12-01') }),
  e('b', { direction: 'outflow', amount: 2500 as MinorUnits, occurredOn: day('2026-12-10') }),
  e('c', { direction: 'outflow', amount: 700 as MinorUnits, occurredOn: day('2026-11-30') }),
  e('d', { status: 'scheduled', amount: 999 as MinorUnits, occurredOn: day('2026-12-05') }),
  e('f', { kind: 'transfer', direction: 'outflow', amount: 300 as MinorUnits, transferGroup: 'g' }),
  e('g', { accountId: other, amount: 5000 as MinorUnits, occurredOn: day('2026-12-05') }),
];

const HALF = 9_000_000_000_000_000 as MinorUnits;

describe('account stats, past 2^53 - 1', () => {
  it('returns too large for a balance and a balance on a date past 2^53 − 1, and exact sums beside it', async () => {
    await seed([
      e('x1', { direction: 'inflow', amount: HALF, occurredOn: day('2026-12-01') }),
      e('x2', { direction: 'inflow', amount: HALF, occurredOn: day('2026-12-02') }),
      e('y1', {
        accountId: other,
        direction: 'inflow',
        amount: 40 as MinorUnits,
        occurredOn: day('2026-12-01'),
      }),
    ]);
    const sums = await listAccountSummaries(client);
    expect(sums.get(cash)).toEqual({ balance: 'too-large', entryCount: 2 });
    expect(sums.get(other)).toEqual({ balance: 40, entryCount: 1 });
    expect(await getAccountBalanceOn(client, cash, day('2026-12-01'))).toBe(9_000_000_000_000_000);
    expect(await getAccountBalanceOn(client, cash, day('2026-12-02'))).toBe('too-large');
    expect(await getAccountBalanceOn(client, other, day('2026-12-02'))).toBe(40);
  });
});

describe('account stats', () => {
  it('summarises balance and entry count per Account', async () => {
    await seed(ledger());
    const sums = await listAccountSummaries(client);
    expect(sums.get(cash)).toEqual({ balance: 6500, entryCount: 5 });
    expect(sums.get(other)).toEqual({ balance: -5000, entryCount: 1 });
  });

  it('balance on a date counts Posted Entries on or before it', async () => {
    await seed(ledger());
    const expected: Record<string, number> = {
      '2026-11-29': 0,
      '2026-11-30': -700,
      '2026-12-01': 9300,
      '2026-12-10': 6800,
      '2027-01-01': 6500,
    };
    for (const [d, balance] of Object.entries(expected)) {
      expect(await getAccountBalanceOn(client, cash, day(d))).toBe(balance);
    }
    expect(await getAccountBalanceOn(client, 'acc-none' as AccountId, day('2026-12-12'))).toBe(0);
  });

  it('lists only that Account, Posted, in range', async () => {
    await seed(ledger());
    const month = await listAccountPeriodEntries(
      client,
      cash,
      periodOf('month', day('2026-12-15')),
    );
    expect(month.map((x) => x.id).sort()).toEqual(['a', 'b', 'f']);
    const all = await listAccountPeriodEntries(
      client,
      cash,
      periodOf('all-time', day('2026-12-15')),
    );
    expect(all.map((x) => x.id).sort()).toEqual(['a', 'b', 'c', 'f']);
  });
});
