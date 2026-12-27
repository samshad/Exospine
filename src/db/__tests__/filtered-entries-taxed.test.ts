// @vitest-environment node
import {
  type CategoryId,
  currencyInfoFor,
  EMPTY_FILTER,
  type Entry,
  type EntryFilter,
  entryMatchesFilter,
  filteredTotals,
  type MinorUnits,
  type TaxRate,
} from '@/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { type FilterSqlContext, scopeOnlyContext } from '../repositories/entry-filter-sql';
import { listFilteredKeys, listFilteredPage } from '../repositories/filtered-entries';
import { filteredTotalGroups } from '../repositories/filtered-totals';
import { migrate } from '../schema/migrate';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { entrySeed } from '../testing/seeds';

const rate = (n: number) => n as TaxRate;
const minor = (n: number) => n as MinorUnits;
const groceries = testCategory({ id: 'cat-groceries' as CategoryId, name: 'Groceries' });

const entry = (id: string, over: Partial<Entry>) =>
  testEntry({ id: id as Entry['id'], amount: minor(1000), ...over });
const entries: readonly Entry[] = [
  entry('rated', { taxRate: rate(13_000), taxAmount: minor(115) }),
  entry('zero', { taxRate: rate(0), taxAmount: minor(0) }),
  entry('rate-only', { taxRate: rate(5_000) }),
  entry('typed', { taxAmount: minor(50) }),
  entry('untaxed', {}),
];
const taxed: EntryFilter = { ...EMPTY_FILTER, taxedOnly: true };

let client: DbClient;
beforeEach(async () => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    {
      sql: `INSERT INTO accounts (id, name, account_type, currency, created_at, updated_at) VALUES (?, 'Cash', 'cash', 'CAD', 0, 0)`,
      params: [testEntry().accountId],
    },
    ...categorySeed([groceries]),
    ...entrySeed(entries),
  ]);
});
afterEach(async () => {
  await client.close();
});

const sqlContext: FilterSqlContext = scopeOnlyContext({ kind: 'all' });
const reference = entries.filter((e) =>
  entryMatchesFilter(e, taxed, {
    accounts: new Map(),
    categories: new Map([[groceries.id, groceries]]),
    scope: { kind: 'all' },
    budgets: [],
    terms: [],
    bounds: new Map(),
    info: currencyInfoFor,
    partner: () => null,
  }),
);
const ids = (list: readonly { readonly id: string }[]) => list.map((e) => e.id).sort();

describe('"Taxed only" read from the database', () => {
  it('lists the Entries the match in memory keeps, 0% and typed tax included', async () => {
    expect(ids(reference)).toEqual(['rate-only', 'rated', 'typed', 'zero']);
    const page = await listFilteredPage(client, taxed, sqlContext, null);
    expect(ids(page.entries)).toEqual(ids(reference));
    const keys = await listFilteredKeys(client, taxed, sqlContext);
    expect(ids(keys)).toEqual(ids(reference));
  });

  it('totals only those Entries', async () => {
    const groups = await filteredTotalGroups(client, taxed, sqlContext);
    expect(filteredTotals(groups)).toEqual([expect.objectContaining({ expense: 4000 })]);
  });
});
