// @vitest-environment node
import {
  type AccountId,
  type Budget,
  type BudgetId,
  type CategoryId,
  type CurrencyCode,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  archiveBudgetStatement,
  createBudgetStatement,
  getBudget,
  listBudgetLimits,
  listBudgets,
  reorderBudgetsStatements,
  unarchiveBudgetStatement,
  updateBudgetStatement,
} from '../repositories/budgets-repository';
import { BUDGET_COLUMNS, BUDGET_LIMIT_COLUMNS } from '../repositories/table-columns';
import { migrate } from '../schema/migrate';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
};
const now = (n: number) => utcMillis(n);
const bid = (t: string) => t as BudgetId;
const budget = (id: string, over: Partial<Budget> = {}) =>
  testBudget({ id: bid(id), name: id, ...over });

describe('migration 0320 tables', () => {
  it('creates both tables complete: every field, no foreign keys', async () => {
    await open();
    const names = async (table: string) =>
      (await client.query<{ name: string }>(`PRAGMA table_info(${table})`)).map((c) => c.name);
    expect(await names('budgets')).toEqual([...BUDGET_COLUMNS]);
    expect(await names('budget_category_limits')).toEqual([...BUDGET_LIMIT_COLUMNS]);
    expect(await names('budget_category_limits')).toEqual([
      'budget_id',
      'category_id',
      'limit_amount',
      'limit_share',
      'updated_at',
    ]);
    expect(await client.query('PRAGMA foreign_key_list(budgets)')).toEqual([]);
    expect(await client.query('PRAGMA foreign_key_list(budget_category_limits)')).toEqual([]);
  });

  it('allows one limit per Budget and Category (stories 10, 32)', async () => {
    await open();
    const limit = (category: string) => ({
      sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, updated_at)
        VALUES ('b1', ?, 100, 7)`,
      params: [category],
    });
    await client.transaction([limit('c1'), limit('c2')]);
    await expect(client.transaction([limit('c1')])).rejects.toThrow(/UNIQUE/i);
    expect(await client.query('SELECT updated_at FROM budget_category_limits')).toEqual([
      { updated_at: 7 },
      { updated_at: 7 },
    ]);
  });

  it('defaults limit_mode to fixed and stores the mode it is given', async () => {
    await open();
    await client.transaction([
      budgetStatement(budget('a')),
      budgetStatement(budget('b', { limitMode: 'percentage' })),
    ]);
    const rows = await client.query<{ id: string; limit_mode: string }>(
      'SELECT id, limit_mode FROM budgets ORDER BY id',
    );
    expect(rows).toEqual([
      { id: 'a', limit_mode: 'fixed' },
      { id: 'b', limit_mode: 'percentage' },
    ]);
  });
});

describe('Budget repository', () => {
  it('creates a Budget at the end and reads every field back (story 10)', async () => {
    await open();
    const full = budget('b1', {
      kind: 'manual',
      side: 'income',
      periodUnit: 'custom',
      endDate: '2026-12-31' as Budget['endDate'],
      accountIds: ['acc-1' as Budget['accountIds'][number]],
      includedCategoryIds: ['c1' as CategoryId],
      excludedCategoryIds: ['c2' as CategoryId],
      countBalanceCorrections: true,
      countLoanEntries: true,
      countGoalDeposits: true,
      colour: 7,
      isPinned: false,
      currency: 'USD' as CurrencyCode,
    });
    await client.transaction([
      accountStatement(testAccount({ id: 'acc-1' as AccountId })),
      ...categorySeed(['c1', 'c2'].map((id) => testCategory({ id: id as CategoryId, name: id }))),
      createBudgetStatement(budget('first'), now(1)),
      createBudgetStatement(full, now(2)),
    ]);

    const list = await listBudgets(client);
    expect(list.map((b) => [b.id, b.sortOrder])).toEqual([
      ['first', 0],
      ['b1', 1],
    ]);
    expect(list[1]).toEqual({ ...full, sortOrder: 1 });
    const stamps = await client.query('SELECT created_at, updated_at FROM budgets WHERE id = ?', [
      'b1',
    ]);
    expect(stamps).toEqual([{ created_at: 2, updated_at: 2 }]);
  });

  it('lists in Plan order, then by name, archived ones too', async () => {
    await open();
    await client.transaction([
      budgetStatement(budget('z', { name: 'Zed', sortOrder: 1 })),
      budgetStatement(budget('y', { name: 'Why', sortOrder: 1, isArchived: true })),
      budgetStatement(budget('x', { name: 'Ex', sortOrder: 0 })),
    ]);
    expect((await listBudgets(client)).map((b) => b.id)).toEqual(['x', 'y', 'z']);
  });

  it('skips a row it cannot read instead of failing the list', async () => {
    await open();
    await client.transaction([
      budgetStatement(budget('ok')),
      { sql: "UPDATE budgets SET kind = 'weird'" },
      budgetStatement(budget('good', { sortOrder: 1 })),
    ]);
    expect((await listBudgets(client)).map((b) => b.id)).toEqual(['good']);
  });

  it('gets one Budget with its limit count and limits (story 12)', async () => {
    await open();
    await client.transaction([
      budgetStatement(budget('b1')),
      {
        sql: `INSERT INTO budget_category_limits VALUES ('b1', 'c2', NULL, 2500, 0), ('b1', 'c1', 5000, NULL, 0), ('b2', 'c1', 1, NULL, 0)`,
      },
    ]);
    const found = await getBudget(client, bid('b1'));
    expect(found?.budget.id).toBe('b1');
    expect(found?.limitCount).toBe(2);
    expect(found?.limits).toEqual([
      { budgetId: 'b1', categoryId: 'c1', limitAmount: 5000, limitShare: null },
      { budgetId: 'b1', categoryId: 'c2', limitAmount: null, limitShare: 2500 },
    ]);
    expect(await getBudget(client, bid('missing'))).toBeNull();
  });

  it('updates the editor fields and keeps order, archive state and limit mode (story 30)', async () => {
    await open();
    await client.transaction([
      budgetStatement(budget('b1', { sortOrder: 4, isArchived: true, limitMode: 'percentage' })),
    ]);
    const edited = budget('b1', {
      name: 'Food',
      amount: 90000 as Budget['amount'],
      periodUnit: 'weekly',
      isPinned: false,
      includedCategoryIds: ['c1' as CategoryId],
      sortOrder: 0,
      isArchived: false,
      limitMode: 'fixed',
    });
    await client.transaction([updateBudgetStatement(edited, now(50))]);

    const [saved] = await listBudgets(client);
    expect(saved).toEqual({ ...edited, sortOrder: 4, isArchived: true, limitMode: 'percentage' });
    const stamp = await client.query('SELECT updated_at FROM budgets');
    expect(stamp).toEqual([{ updated_at: 50 }]);
  });

  it('never moves updated_at back, even on a slow clock (stamp rule)', async () => {
    await open();
    await client.transaction([createBudgetStatement(budget('b1'), now(100))]);
    await client.transaction([updateBudgetStatement(budget('b1', { name: 'N' }), now(10))]);
    await client.transaction([archiveBudgetStatement(bid('b1'), now(5))]);
    expect(await client.query('SELECT updated_at FROM budgets')).toEqual([{ updated_at: 102 }]);
  });

  it('archives and restores, keeping the Budget and its limits (story 37)', async () => {
    await open();
    await client.transaction([
      budgetStatement(budget('b1')),
      { sql: `INSERT INTO budget_category_limits VALUES ('b1', 'c1', 5000, NULL, 0)` },
    ]);
    await client.transaction([archiveBudgetStatement(bid('b1'), now(5))]);
    expect((await listBudgets(client))[0]?.isArchived).toBe(true);
    expect((await getBudget(client, bid('b1')))?.limitCount).toBe(1);

    await client.transaction([unarchiveBudgetStatement(bid('b1'), now(6))]);
    expect((await listBudgets(client))[0]?.isArchived).toBe(false);
  });

  it('lists every limit of every Budget, in Budget then Category order', async () => {
    await open();
    await client.transaction([
      budgetStatement(budget('b2')),
      budgetStatement(budget('b1')),
      { sql: `INSERT INTO budget_category_limits VALUES ('b2', 'c1', NULL, 2500, 0)` },
      { sql: `INSERT INTO budget_category_limits VALUES ('b1', 'c2', 700, NULL, 0)` },
      { sql: `INSERT INTO budget_category_limits VALUES ('b1', 'c1', 500, NULL, 0)` },
    ]);
    const limits = await listBudgetLimits(client);
    expect(limits.map((l) => `${l.budgetId}:${l.categoryId}`)).toEqual(['b1:c1', 'b1:c2', 'b2:c1']);
    expect(limits[2]).toMatchObject({ limitAmount: null, limitShare: 2500 });
  });

  it('reorders: one update per Budget that moved, none for a missing one (story 12)', async () => {
    await open();
    await client.transaction([
      budgetStatement(budget('a', { sortOrder: 0 })),
      budgetStatement(budget('b', { sortOrder: 1 })),
      budgetStatement(budget('c', { sortOrder: 2 })),
    ]);
    const current = await listBudgets(client);
    const statements = reorderBudgetsStatements(
      current,
      [bid('c'), bid('a'), bid('b'), bid('gone')],
      now(9),
    );
    expect(statements).toHaveLength(3);
    await client.transaction(statements);
    expect((await listBudgets(client)).map((b) => b.id)).toEqual(['c', 'a', 'b']);
    expect(
      reorderBudgetsStatements(await listBudgets(client), [bid('c'), bid('a'), bid('b')], now(10)),
    ).toEqual([]);
  });
});
