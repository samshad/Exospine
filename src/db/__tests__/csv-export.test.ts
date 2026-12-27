// @vitest-environment node
import {
  type AccountId,
  type BookId,
  type CategoryId,
  type CivilDate,
  createCurrencyRegistry,
  type CurrencyCode,
  type CurrencyInfo,
  EMPTY_FILTER,
  type EntryId,
  HOME_BOOK_ID,
  type MinorUnits,
  type UtcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  listAllEntriesForExport,
  listFilteredEntriesForExport,
} from '../repositories/csv-export-repository';
import type { FilterSqlContext } from '../repositories/entry-filter-sql';
import { listFilteredKeys, listFilteredPage } from '../repositories/filtered-entries';
import { filteredTotalGroups } from '../repositories/filtered-totals';
import { migrate } from '../schema/migrate';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { bookSeed, categorySeed, entrySeed, testBook, testCategory } from '../testing';

let client: DbClient | undefined;
afterEach(async () => {
  if (client !== undefined) {
    await client.close();
    client = undefined;
  }
});

const made = createCurrencyRegistry();
if (!made.ok) throw new Error('registry');
const registry = made.value;
const info = (c: CurrencyCode): CurrencyInfo => {
  const found = registry.find(c);
  if (!found.ok) throw new Error('currency');
  return found.value;
};

const CAD = 'CAD' as CurrencyCode;
const eid = (s: string) => s as EntryId;
const aid = (s: string) => s as AccountId;
const cid = (s: string) => s as CategoryId;
const bid = (s: string) => s as BookId;
const day = (s: string) => s as CivilDate;
const minor = (n: number) => n as MinorUnits;
const ms = (n: number) => n as UtcMillis;

const ctx: FilterSqlContext = {
  scope: { kind: 'all' },
  budgets: [],
  info,
  currencies: [CAD],
};

describe('filtered-entries status = posted guard', () => {
  it('excludes scheduled and skipped entries from page, keys, and totals', async () => {
    client = await createMemoryClient();
    await migrate(client);
    await client.transaction(
      entrySeed([
        testEntry({
          id: eid('e-posted'),
          accountId: aid('cash'),
          categoryId: cid('groc'),
          bookId: bid(HOME_BOOK_ID),
          status: 'posted',
          amount: minor(1500),
          currency: CAD,
          occurredOn: day('2026-03-01'),
          createdAt: ms(100),
          updatedAt: ms(100),
        }),
        testEntry({
          id: eid('e-sched'),
          accountId: aid('cash'),
          categoryId: cid('groc'),
          bookId: bid(HOME_BOOK_ID),
          status: 'scheduled',
          scheduleKind: 'upcoming',
          dueOn: day('2026-03-10'),
          amount: minor(2500),
          currency: CAD,
          occurredOn: day('2026-03-10'),
          createdAt: ms(200),
          updatedAt: ms(200),
        }),
        testEntry({
          id: eid('e-skip'),
          accountId: aid('cash'),
          categoryId: cid('groc'),
          bookId: bid(HOME_BOOK_ID),
          status: 'skipped',
          scheduleKind: 'repeating',
          dueOn: day('2026-03-05'),
          amount: minor(3500),
          currency: CAD,
          occurredOn: day('2026-03-05'),
          createdAt: ms(300),
          updatedAt: ms(300),
        }),
      ]),
    );

    const page = await listFilteredPage(client, EMPTY_FILTER, ctx, null);
    expect(page.entries.map((e) => e.id)).toEqual(['e-posted']);

    const keys = await listFilteredKeys(client, EMPTY_FILTER, ctx);
    expect(keys.map((k) => k.id)).toEqual(['e-posted']);

    const totals = await filteredTotalGroups(client, EMPTY_FILTER, ctx);
    expect(totals).toHaveLength(1);
    expect(totals[0]?.amount).toBe(1500);
  });
});

describe('csv-export-repository', () => {
  async function seedForExport(): Promise<DbClient> {
    const db = await createMemoryClient();
    client = db;
    await migrate(db);
    await db.transaction([
      {
        sql: `INSERT INTO accounts (id, name, account_type, currency, created_at, updated_at)
              VALUES ('cash', 'Cash', 'cash', 'CAD', 1, 1)`,
      },
      ...bookSeed([testBook({ id: bid('biz'), name: 'Studio', kind: 'business' })]),
      ...categorySeed([
        testCategory({ id: cid('groc'), name: 'Groceries', kind: 'expense' }),
        testCategory({ id: cid('fruit'), name: 'Fruit', kind: 'expense', parentId: cid('groc') }),
      ]),
      ...entrySeed([
        testEntry({
          id: eid('e-b'),
          accountId: aid('cash'),
          categoryId: cid('groc'),
          subcategoryId: cid('fruit'),
          bookId: bid('biz'),
          status: 'posted',
          amount: minor(2000),
          currency: CAD,
          occurredOn: day('2026-03-02'),
          timeOfDay: 600,
          createdAt: ms(200),
          updatedAt: ms(200),
        }),
        testEntry({
          id: eid('e-a2'),
          accountId: aid('cash'),
          categoryId: cid('groc'),
          bookId: bid(HOME_BOOK_ID),
          status: 'posted',
          amount: minor(1000),
          currency: CAD,
          occurredOn: day('2026-03-01'),
          timeOfDay: 540,
          createdAt: ms(300),
          updatedAt: ms(300),
        }),
        testEntry({
          id: eid('e-a1'),
          accountId: aid('cash'),
          categoryId: cid('groc'),
          bookId: bid(HOME_BOOK_ID),
          status: 'scheduled',
          scheduleKind: 'upcoming',
          dueOn: day('2026-03-01'),
          amount: minor(500),
          currency: CAD,
          occurredOn: day('2026-03-01'),
          timeOfDay: null,
          createdAt: ms(100),
          updatedAt: ms(100),
        }),
      ]),
    ]);
    return db;
  }

  it('listAllEntriesForExport returns all statuses oldest first with joined metadata', async () => {
    const db = await seedForExport();
    const rows = await listAllEntriesForExport(db);
    expect(rows.map((r) => r.entry.id)).toEqual(['e-a1', 'e-a2', 'e-b']);
    expect(rows[0]?.book?.name).toBe('Home');
    expect(rows[2]?.account?.name).toBe('Cash');
    expect(rows[2]?.category?.name).toBe('Groceries');
    expect(rows[2]?.subcategory?.name).toBe('Fruit');
    expect(rows[2]?.book?.name).toBe('Studio');
  });

  it('listFilteredEntriesForExport respects EntryFilter and posted-only guard oldest first', async () => {
    const db = await seedForExport();
    const rows = await listFilteredEntriesForExport(db, EMPTY_FILTER, ctx);
    expect(rows.map((r) => r.entry.id)).toEqual(['e-a2', 'e-b']);

    const bizOnly = await listFilteredEntriesForExport(db, EMPTY_FILTER, {
      ...ctx,
      scope: { kind: 'one', bookId: bid('biz') },
    });
    expect(bizOnly.map((r) => r.entry.id)).toEqual(['e-b']);
  });
});
