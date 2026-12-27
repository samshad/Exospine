// @vitest-environment node
import {
  type AccountId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type MinorUnits,
  TOO_LARGE,
  MAX_MINOR_UNITS,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { getAccountFirstCount } from '../repositories/account-stats-repository';
import { deleteEntryRowStatement } from '../repositories/recently-deleted-statements';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { made, openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const OTHER = 'acc-other' as AccountId;
const today = '2026-12-26' as CivilDate;

const fix = (id: string, date: string, amount: number, over: Partial<Entry> = {}) =>
  made(id, date, {
    kind: 'balance-correction',
    categoryId: null,
    direction: 'inflow',
    amount: amount as MinorUnits,
    ...over,
  });

async function open(entries: readonly Entry[]): Promise<void> {
  client = await openLedger(entries);
  await client.transaction([accountStatement(testAccount({ id: OTHER }))]);
}

const read = () => getAccountFirstCount(client, DEFAULT_ACCOUNT_ID, today);

describe('getAccountFirstCount', () => {
  it('gives the earliest counted day and the signed sum of its corrections only', async () => {
    await open([
      made('spent', '2026-01-10'),
      fix('a', '2026-03-04', 1000),
      fix('b', '2026-03-04', 250, { direction: 'outflow' }),
      fix('c', '2026-03-05', 9),
    ]);
    expect(await read()).toEqual({ on: '2026-03-04', amount: 750 });
  });

  it('leaves out Scheduled, deleted, future and other Accounts’ corrections', async () => {
    await open([
      fix('waiting', '2026-01-01', 1, { status: 'scheduled' }),
      fix('gone', '2026-02-01', 2),
      fix('elsewhere', '2026-02-02', 3, { accountId: OTHER }),
      fix('future', '2026-12-27', 4),
    ]);
    await client.transaction([deleteEntryRowStatement('gone')]);
    expect(await read()).toBeNull();
  });

  it('counts a correction dated today', async () => {
    await open([fix('now', today, 5)]);
    expect(await read()).toEqual({ on: today, amount: 5 });
  });

  it('says too large for a sum past the limit', async () => {
    await open([fix('a', '2026-03-04', MAX_MINOR_UNITS), fix('b', '2026-03-04', MAX_MINOR_UNITS)]);
    expect(await read()).toEqual({ on: '2026-03-04', amount: TOO_LARGE });
  });
});
