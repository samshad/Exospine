// @vitest-environment node
import {
  type BudgetId,
  type BudgetLimit,
  type CategoryId,
  buildDeleteBundle,
  deleteMarker,
  limitRemovedRow,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  convertAllLimits,
  getBudget,
  removeLimit,
  upsertLimit,
} from '../repositories/budgets-repository';
import { guardedBundleStatements, rowsStampSql } from '../repositories/guarded-delete-statements';
import { migrate } from '../schema/migrate';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const bid = 'bud' as BudgetId;
const cat = (id: string) => id as CategoryId;
const fixed = (category: string, amount: number): BudgetLimit => ({
  budgetId: bid,
  categoryId: cat(category),
  limitAmount: amount as MinorUnits,
  limitShare: null,
});
const share = (category: string, basisPoints: number): BudgetLimit => ({
  budgetId: bid,
  categoryId: cat(category),
  limitAmount: null,
  limitShare: basisPoints,
});

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...categorySeed(['food', 'fun', 'a', 'b'].map((id) => testCategory({ id: cat(id), name: id }))),
    budgetStatement(testBudget({ id: bid })),
  ]);
};
const stored = async () => (await getBudget(client, bid)) ?? { budget: null, limits: [] };
const stamps = () =>
  client.query<{ category_id: string; updated_at: number }>(
    'SELECT category_id, updated_at FROM budget_category_limits ORDER BY category_id',
  );
const markers = () =>
  client.query<{ id: string; table_name: string; row_id: string; deleted_at: number }>(
    'SELECT id, table_name, row_id, deleted_at FROM delete_markers',
  );

describe('upsertLimit', () => {
  it('sets a limit, then replaces it in place and stamps each save (story 71)', async () => {
    await open();
    await client.transaction([upsertLimit(fixed('food', 5000), utcMillis(100))]);
    await client.transaction([upsertLimit(share('food', 2500), utcMillis(50))]);
    expect((await stored()).limits).toEqual([share('food', 2500)]);
    expect(await stamps()).toEqual([{ category_id: 'food', updated_at: 101 }]);
  });

  it('writes nothing once the Budget is gone, so no orphan limit is left', async () => {
    await open();
    await client.transaction([
      upsertLimit({ ...fixed('food', 5000), budgetId: 'gone' as BudgetId }, utcMillis(100)),
    ]);
    expect(await stamps()).toEqual([]);
  });
});

describe('removeLimit', () => {
  it('removes the limit and writes its marker with Item ID <budgetId>:<categoryId> (stories 72, 75)', async () => {
    await open();
    await client.transaction([
      upsertLimit(fixed('food', 5000), utcMillis(100)),
      upsertLimit(fixed('fun', 700), utcMillis(100)),
    ]);
    await client.transaction(removeLimit(bid, cat('food'), utcMillis(50), 'act1'));
    expect((await stored()).limits).toEqual([fixed('fun', 700)]);
    expect(await markers()).toEqual([
      {
        id: 'act1:budget_category_limits:bud:food',
        table_name: 'budget_category_limits',
        row_id: 'bud:food',
        deleted_at: 101,
      },
    ]);
  });

  it('leaves no marker when the limit is already gone', async () => {
    await open();
    await client.transaction(removeLimit(bid, cat('food'), utcMillis(50), 'act1'));
    expect(await markers()).toEqual([]);
  });
});

describe('convertAllLimits', () => {
  it('changes every limit, the Budget limit mode and the stamps in one write (story 73)', async () => {
    await open();
    await client.transaction([
      upsertLimit(fixed('a', 100), utcMillis(10)),
      upsertLimit(fixed('b', 200), utcMillis(10)),
    ]);
    await client.transaction(
      convertAllLimits(
        testBudget({ id: bid }),
        [share('a', 1000), share('b', 2000)],
        'percentage',
        utcMillis(500),
      ),
    );
    const { budget, limits } = await stored();
    expect(budget?.limitMode).toBe('percentage');
    expect(limits).toEqual([share('a', 1000), share('b', 2000)]);
    // A switched limit keeps its own stamp plus 1; only the Budget gets the time of the switch.
    expect((await stamps()).map((row) => row.updated_at)).toEqual([11, 11]);
    const [row] = await client.query<{ updated_at: number }>('SELECT updated_at FROM budgets');
    expect(row?.updated_at).toBe(500);
  });

  it('is all or nothing: a Budget already converted elsewhere keeps its limits', async () => {
    await open();
    await client.transaction([upsertLimit(share('a', 1000), utcMillis(10))]);
    await client.transaction([{ sql: `UPDATE budgets SET limit_mode = 'percentage'`, params: [] }]);
    await client.transaction(
      convertAllLimits(testBudget({ id: bid }), [share('a', 9999)], 'percentage', utcMillis(500)),
    );
    expect((await stored()).limits).toEqual([share('a', 1000)]);
  });

  it('stores nothing when one statement fails', async () => {
    await open();
    await client.transaction([upsertLimit(fixed('a', 100), utcMillis(10))]);
    const statements = convertAllLimits(
      testBudget({ id: bid }),
      [share('a', 1000)],
      'percentage',
      utcMillis(500),
    );
    await expect(
      client.transaction([
        ...statements,
        { sql: 'INSERT INTO no_such_table VALUES (1)', params: [] },
      ]),
    ).rejects.toBeDefined();
    expect((await stored()).limits).toEqual([fixed('a', 100)]);
    expect((await stored()).budget?.limitMode).toBe('fixed');
  });
});

describe('per-limit marker rows', () => {
  it('rowsStampSql reads a limit by Budget and Category, not by id', async () => {
    await open();
    await client.transaction([upsertLimit(fixed('food', 5000), utcMillis(900))]);
    const marker = deleteMarker('g', limitRemovedRow(bid, cat('food')), utcMillis(5));
    const stamp = rowsStampSql([marker], utcMillis(5));
    const [row] = await client.query<{ n: number }>(`SELECT ${stamp.sql} AS n`, [...stamp.params]);
    expect(row?.n).toBe(901);
    expect(marker.rowId).toBe('bud:food');
  });

  it('guardedBundleStatements writes the limit marker from the limit row, stamped from its own stamp', async () => {
    await open();
    const budget = testBudget({ id: bid });
    await client.transaction([upsertLimit(fixed('food', 5000), utcMillis(900))]);
    const bundle = buildDeleteBundle(
      [{ type: 'budget', budget, limits: [], manualEntryIds: [], excludedEntryIds: [] }],
      utcMillis(5),
      'g',
    );
    const marker = deleteMarker('g', limitRemovedRow(bid, cat('food')), utcMillis(5));
    const guard = { sql: '1 = 1', params: [] };
    const [first] = guardedBundleStatements({ ...bundle, markers: [marker] }, guard, utcMillis(5));
    await client.transaction(first === undefined ? [] : [first]);
    expect(await markers()).toEqual([
      {
        id: 'g:budget_category_limits:bud:food',
        table_name: 'budget_category_limits',
        row_id: 'bud:food',
        deleted_at: 901,
      },
    ]);
  });
});
