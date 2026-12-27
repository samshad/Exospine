// @vitest-environment node
import {
  type CivilDate,
  createCurrencyRegistry,
  type CurrencyCode,
  EMPTY_FILTER,
  type Entry,
  type EntryFilter,
  filteredTotals,
  type MinorUnits,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  currenciesInUse,
  listFilteredKeys,
  listFilteredPage,
} from '../repositories/filtered-entries';
import { filteredTotalGroups } from '../repositories/filtered-totals';
import type { FilterSqlContext } from '../repositories/entry-filter-sql';
import { migrate } from '../schema/migrate';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { entrySeed, firstRunSeed } from '../testing/seeds';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const CAD = 'CAD' as CurrencyCode;
const made = createCurrencyRegistry();
if (!made.ok) throw new Error('registry');
const info = (code: CurrencyCode) => {
  const found = made.value.find(code);
  if (!found.ok) throw new Error('currency');
  return found.value;
};

const row = (id: string, over: Partial<Entry>): Entry =>
  testEntry({
    id: id as Entry['id'],
    amount: 1000 as MinorUnits,
    occurredOn: '2026-12-10' as CivilDate,
    ...over,
  });

const waiting = { status: 'scheduled', scheduleKind: 'upcoming' } as const;

async function open(): Promise<FilterSqlContext> {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...firstRunSeed(CAD),
    ...entrySeed([
      row('paid', {}),
      row('waits', { ...waiting, amount: 5000 as MinorUnits }),
      row('skips', { status: 'skipped', scheduleKind: 'upcoming', amount: 7000 as MinorUnits }),
    ]),
  ]);
  return { scope: { kind: 'all' }, budgets: [], info, currencies: await currenciesInUse(client) };
}

const filter: EntryFilter = { ...EMPTY_FILTER };

describe('the Entries list leaves out waiting and skipped rows', () => {
  it('lists only the posted row (stories 122, 124)', async () => {
    const ctx = await open();
    const page = await listFilteredPage(client, filter, ctx, null);
    expect(page.entries.map((entry) => entry.id)).toEqual(['paid']);
    const keys = await listFilteredKeys(client, filter, ctx);
    expect(keys.map((key) => key.id)).toEqual(['paid']);
  });

  it('leaves them out of the totals and Net (stories 122, 124)', async () => {
    const ctx = await open();
    const totals = filteredTotals(await filteredTotalGroups(client, filter, ctx));
    expect(totals).toMatchObject([{ currency: CAD, income: 0, expense: 1000, net: -1000 }]);
  });
});
