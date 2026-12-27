// @vitest-environment node
/** A Budget changes its currency: its Category Limits keep their number (#700). */
import {
  type Budget,
  type BudgetId,
  type CategoryId,
  type CurrencyCode,
  ISO_REGISTRY,
  limitInDecimals,
  MAX_MINOR_UNITS,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { limitHeldBack } from '../repositories/budget-limit-writes';
import { saveBudgetStatements, upsertLimit } from '../repositories/budgets-repository';
import { migrate } from '../schema/migrate';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
const code = (value: string) => value as CurrencyCode;
const AMOUNTS = [0, 1, 30, 49, 50, 30050, MAX_MINOR_UNITS];
const CATEGORIES = AMOUNTS.map((_, i) => `c${String(i)}` as CategoryId);
const food = 'c0' as CategoryId;

const budgetIn = (currency: string, id = 'bud', over: Partial<Budget> = {}) =>
  testBudget({
    id: id as BudgetId,
    currency: code(currency),
    amount: 40000 as MinorUnits,
    ...over,
  });

const custom = (currency: string, exponent: number): Statement => ({
  sql: `INSERT INTO custom_currencies (id, code, name, symbol, exponent, created_at, updated_at)
    VALUES (?, ?, 'Coin', 'X', ?, 0, 0)`,
  params: [currency, currency, exponent],
});

const limitRow = (budgetId: string, categoryId: string, amount: number): Statement => ({
  sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
    VALUES (?, ?, ?, NULL, 5)`,
  params: [budgetId, categoryId, amount],
});

beforeEach(async () => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...categorySeed(CATEGORIES.map((id) => testCategory({ id, name: id }))),
    custom('EIGHT', 8),
    custom('pts', 0),
    custom('BAD', 99),
  ]);
});
afterEach(async () => {
  await client.close();
});

const limits = (budgetId = 'bud') =>
  client.query<{ limit_amount: number; type: string; updated_at: number }>(
    `SELECT limit_amount, typeof(limit_amount) AS type, updated_at
      FROM budget_category_limits WHERE budget_id = ? ORDER BY category_id`,
    [budgetId],
  );
const amounts = async (budgetId = 'bud') => (await limits(budgetId)).map((row) => row.limit_amount);
const storedBudget = async () =>
  (await client.query('SELECT currency, updated_at FROM budgets WHERE id = ?', ['bud']))[0];

const seed = (stored: Budget, rows: readonly number[] = [30000]) =>
  client.transaction([
    budgetStatement(stored),
    ...rows.map((amount, i) => limitRow(stored.id, CATEGORIES[i] as string, amount)),
  ]);
const save = (next: Budget, opened: Budget, now = 100) =>
  client.transaction(saveBudgetStatements(next, opened, utcMillis(now)));

describe('parity with `limitInDecimals`', () => {
  const decimals = new Map<string, number>([
    ['CAD', 2],
    ['EIGHT', 8],
    ...ISO_REGISTRY.all()
      .filter((info) => info.exponent !== 2)
      .map((info): [string, number] => [info.code, info.exponent]),
  ]);

  it('stores the same exact integer for every pair of currencies', async () => {
    await seed(budgetIn('CAD'), AMOUNTS);
    for (const [from, fromDecimals] of decimals) {
      for (const [to, toDecimals] of decimals) {
        await client.transaction([
          { sql: 'UPDATE budgets SET currency = ?', params: [from] },
          ...AMOUNTS.map((amount, i) => ({
            sql: 'UPDATE budget_category_limits SET limit_amount = ? WHERE category_id = ?',
            params: [amount, CATEGORIES[i] as string],
          })),
        ]);
        await save(budgetIn(to), budgetIn(from));
        const rows = await limits();
        expect([from, to, rows.map((row) => row.limit_amount)]).toEqual([
          from,
          to,
          AMOUNTS.map((n) => limitInDecimals(n as MinorUnits, fromDecimals, toDecimals)),
        ]);
        expect(rows.every((row) => row.type === 'integer')).toBe(true);
      }
    }
  });
});

it.each([
  ['a Custom Currency stored in small letters', 'PTS', 300],
  ['one with an exponent no currency can have', 'BAD', 30000],
])('%s gives the decimals the app reads', async (_, to, wanted) => {
  await seed(budgetIn('CAD'));
  await save(budgetIn(to), budgetIn('CAD'));
  expect(await amounts()).toEqual([wanted]);
});

it('a save that is held back changes nothing, and scales once when it is saved later', async () => {
  const opened = budgetIn('CAD', 'bud', { includedCategoryIds: [food] });
  await seed(opened);
  const before = [await storedBudget(), await limits()];
  const gone = budgetIn('JPY', 'bud', {
    includedCategoryIds: [food, 'gone' as CategoryId],
  });
  await save(gone, opened);
  await save(gone, opened, 200);
  expect([await storedBudget(), await limits()]).toEqual(before);
  const fixed = budgetIn('JPY', 'bud', { includedCategoryIds: [food] });
  await save(fixed, opened, 300);
  await save(fixed, opened, 300);
  expect(await amounts()).toEqual([300]);
});

it('the batch sent twice scales once, with the limit one stamp up', async () => {
  await seed(budgetIn('CAD'));
  await save(budgetIn('JPY'), budgetIn('CAD'));
  await save(budgetIn('JPY'), budgetIn('CAD'));
  expect(await limits()).toEqual([{ limit_amount: 300, type: 'integer', updated_at: 6 }]);
});

it('leaves the limit as it was when the save fails', async () => {
  await seed(budgetIn('CAD'));
  const first = saveBudgetStatements(budgetIn('JPY'), budgetIn('CAD'), utcMillis(100)).slice(0, 1);
  await expect(
    client.transaction([...first, { sql: 'INSERT INTO none VALUES (1)' }]),
  ).rejects.toThrow();
  expect(await amounts()).toEqual([30000]);
});

it('changes only the limits of the saved Budget', async () => {
  await seed(budgetIn('CAD'));
  await seed(budgetIn('CAD', 'other'));
  await save(budgetIn('JPY'), budgetIn('CAD'));
  expect([await amounts(), await amounts('other')]).toEqual([[300], [30000]]);
});

it('scales from the stored currency, not from the one the form read', async () => {
  await seed(budgetIn('JPY'), [300]);
  await save(budgetIn('KWD'), budgetIn('CAD'));
  expect(await amounts()).toEqual([300000]);
});

// The rescale is a writer of limits, so `limitHeldBack` must still tell the two apart.
it.each([
  ['a limit that landed, then the currency change, is not called unsaved', 'CAD', false, 500],
  ['a refused limit, then the currency change, is called unsaved', 'USD', true, 300],
] as const)('%s', async (_, typedUnder, told, stored) => {
  await seed(budgetIn('CAD'));
  const under = { limitMode: 'fixed' as const, currency: code(typedUnder) };
  const typed = { budgetId: 'bud' as BudgetId, categoryId: food, limitShare: null };
  await client.transaction([
    upsertLimit({ ...typed, limitAmount: 50000 as MinorUnits }, utcMillis(50), under),
  ]);
  await save(budgetIn('JPY'), budgetIn('CAD'));
  expect(await amounts()).toEqual([stored]);
  expect(await limitHeldBack(client, { ...typed, under }, utcMillis(50))).toBe(told);
});
