// @vitest-environment node
import {
  type AccountId,
  accountPeriodTotals,
  type CivilDate,
  type CurrencyCode,
  type EntryId,
  type MinorUnits,
  periodOf,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listAccountPeriodEntries } from '../repositories/account-stats-repository';
import { deleteEntryRowStatement } from '../repositories/recently-deleted-statements';
import { migrate } from '../schema/migrate';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { entrySeed, firstRunSeed } from '../testing/seeds';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const cash = 'acc-cash' as AccountId;
const payment = (id: string, amount: number, occurredOn: string) =>
  testEntry({
    id: id as EntryId,
    accountId: cash,
    kind: 'tax-settlement',
    categoryId: null,
    direction: 'outflow',
    amount: amount as MinorUnits,
    occurredOn: occurredOn as CivilDate,
  });

describe('an Account’s tax totals from its period read (#706)', () => {
  it('leaves out a payment outside the period and a deleted one', async () => {
    client = await createMemoryClient();
    await migrate(client);
    await client.transaction(firstRunSeed('CAD' as CurrencyCode));
    await client.transaction(
      entrySeed([
        payment('in', 12000, '2026-12-05'),
        payment('before', 700, '2026-11-30'),
        payment('gone', 900, '2026-12-06'),
      ]),
    );
    // Deleting an Entry takes its row out; only Recently Deleted keeps it.
    await client.transaction([deleteEntryRowStatement('gone')]);
    const month = periodOf('month', '2026-12-12' as CivilDate);
    const entries = await listAccountPeriodEntries(client, cash, month);
    expect(accountPeriodTotals(entries, []).tax?.map((part) => part.value)).toEqual([12000]);
  });
});
