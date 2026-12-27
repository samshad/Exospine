// @vitest-environment node
import { type AccountId, type BookId, type BudgetId, type CategoryId, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { deleteAccountStatements } from '../repositories/account-delete-repository';
import { getAccountUsage } from '../repositories/account-stats-repository';
import { deleteBookStatements, getBookUsage } from '../repositories/book-delete-repository';
import { deleteBudgetStatements, listBudgetLinks } from '../repositories/budget-delete-repository';
import { listCategories } from '../repositories/categories-repository';
import {
  deleteCategoryStatements,
  getCategoryDeleteTarget,
  getCategoryUsage,
} from '../repositories/category-delete-repository';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { listSavedTitles } from '../repositories/saved-titles-repository';
import { unusedSql } from '../repositories/usage-repository';
import { migrate } from '../schema/migrate';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const aid = 'acct' as AccountId;
const book = testBook({ id: 'studio' as BookId });
const food = testCategory({ id: 'food' as CategoryId, name: 'Food' });
const rent = testCategory({ id: 'rent' as CategoryId, name: 'Rent' });
const tools = testCategory({ id: 'tools' as CategoryId, name: 'Tools' });

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...bookSeed([book]),
    ...categorySeed([food, rent, tools]),
    accountStatement(testAccount({ id: aid, name: 'Acct', sortOrder: 0 })),
  ]);
};
const deleteCategory = async (category: CategoryId) => {
  const target = await getCategoryDeleteTarget(
    client,
    (await listCategories(client)).find((c) => c.id === category) ?? food,
    await listCategories(client),
    await listSavedTitles(client),
  );
  await client.transaction(deleteCategoryStatements(target, utcMillis(9000), 'g1'));
};
const categoryIds = async () => (await listCategories(client)).map((c) => c.id);

describe('Budget usage counts', () => {
  it('counts a live Budget for an Account as a budget, apart from deleted entries, and marks it not free', async () => {
    await open();
    await client.transaction([
      budgetStatement(testBudget({ id: 'b1' as BudgetId, accountIds: [aid] })),
      budgetStatement(testBudget({ id: 'b2' as BudgetId, accountIds: [] })),
    ]);
    expect(await getAccountUsage(client, aid)).toEqual({
      entries: 0,
      budgets: 1,
      loans: 0,
      deletedEntries: 0,
      deletedItems: 0,
    });
    const { sql, params } = unusedSql({ accountId: aid }, 'own');
    const rows = await client.query<{ free: number }>(`SELECT (${sql}) AS free`, params);
    expect(rows[0]?.free).toBe(0);
  });

  it('counts a live Budget for a Book by its Book, and for a Category by include or exclude', async () => {
    await open();
    await client.transaction([
      budgetStatement(testBudget({ id: 'b1' as BudgetId, bookId: book.id })),
      budgetStatement(testBudget({ id: 'b2' as BudgetId, includedCategoryIds: [food.id] })),
      budgetStatement(testBudget({ id: 'b3' as BudgetId, excludedCategoryIds: [food.id] })),
    ]);
    expect(await getBookUsage(client, book.id)).toEqual({
      entries: 0,
      budgets: 1,
      loans: 0,
      taxFilings: 0,
      deletedItems: 0,
    });
    expect(await getCategoryUsage(client, food.id)).toEqual({
      entries: 0,
      budgets: 2,
      loans: 0,
      deletedItems: 0,
    });
    expect((await getCategoryUsage(client, rent.id)).budgets).toBe(0);
  });

  it('counts a Budget in Recently Deleted as a deleted item for its Book, Category and Account, never as a deleted entry', async () => {
    await open();
    const budget = testBudget({
      id: 'b1' as BudgetId,
      bookId: book.id,
      accountIds: [aid],
      includedCategoryIds: [food.id],
    });
    await client.transaction([budgetStatement(budget)]);
    const linked = await listBudgetLinks(client, budget.id);
    await client.transaction(deleteBudgetStatements(budget, [], linked, utcMillis(5000), 'gb'));
    expect(await listAllBinItems(client)).toHaveLength(1);
    expect(await getBookUsage(client, book.id)).toEqual({
      entries: 0,
      budgets: 0,
      loans: 0,
      taxFilings: 0,
      deletedItems: 1,
    });
    expect(await getCategoryUsage(client, food.id)).toEqual({
      entries: 0,
      budgets: 0,
      loans: 0,
      deletedItems: 1,
    });
    expect(await getAccountUsage(client, aid)).toEqual({
      entries: 0,
      budgets: 0,
      loans: 0,
      deletedEntries: 0,
      deletedItems: 1,
    });
  });

  it('keeps a deleted Budget from letting its Book, Category or Account be deleted', async () => {
    await open();
    const budget = testBudget({
      id: 'b1' as BudgetId,
      bookId: book.id,
      accountIds: [aid],
      includedCategoryIds: [food.id],
    });
    await client.transaction([budgetStatement(budget)]);
    const linked = await listBudgetLinks(client, budget.id);
    await client.transaction(deleteBudgetStatements(budget, [], linked, utcMillis(5000), 'gb'));
    await client.transaction(deleteBookStatements(book, utcMillis(9000), 'g1'));
    await deleteCategory(food.id);
    const account = testAccount({ id: aid, name: 'Acct', sortOrder: 0 });
    await client.transaction(deleteAccountStatements(account, null, utcMillis(9000), 'g2'));
    expect(await listAllBinItems(client)).toHaveLength(1);
    expect(await categoryIds()).toContain('food');
    const { sql, params } = unusedSql({ accountId: aid }, 'own');
    const rows = await client.query<{ free: number }>(`SELECT (${sql}) AS free`, params);
    expect(rows[0]?.free).toBe(0);
  });
});

describe('Budget write guards', () => {
  it('refuses to delete a Book a live Budget names, in the same batch', async () => {
    await open();
    await client.transaction([budgetStatement(testBudget({ bookId: book.id }))]);
    await client.transaction(deleteBookStatements(book, utcMillis(9000), 'g1'));
    expect(await listAllBinItems(client)).toHaveLength(0);
    expect(await client.query("SELECT id FROM books WHERE id = 'studio'")).toHaveLength(1);
  });

  it('refuses to delete a Category a live Budget includes or excludes', async () => {
    await open();
    await client.transaction([
      budgetStatement(testBudget({ id: 'b1' as BudgetId, includedCategoryIds: [food.id] })),
      budgetStatement(testBudget({ id: 'b2' as BudgetId, excludedCategoryIds: [rent.id] })),
    ]);
    await deleteCategory(food.id);
    await deleteCategory(rent.id);
    expect(await categoryIds()).toEqual(expect.arrayContaining(['food', 'rent']));
    expect(await listAllBinItems(client)).toHaveLength(0);
  });

  it('lets a Category go when the Budget has only a limit on it (its own limits never block)', async () => {
    await open();
    await client.transaction([
      budgetStatement(testBudget({ id: 'b1' as BudgetId })),
      {
        sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
          VALUES ('b1', 'tools', 5000, NULL, 1)`,
        params: [],
      },
    ]);
    await deleteCategory(tools.id);
    expect(await categoryIds()).not.toContain('tools');
    expect(await listAllBinItems(client)).toHaveLength(1);
  });

  it('refuses to delete an Account a live Budget names, and lets it go once the Budget has none', async () => {
    await open();
    await client.transaction([budgetStatement(testBudget({ accountIds: [aid] }))]);
    const account = testAccount({ id: aid, name: 'Acct', sortOrder: 0 });
    await client.transaction(deleteAccountStatements(account, null, utcMillis(9000), 'g1'));
    expect(await listAllBinItems(client)).toHaveLength(0);

    await client.transaction([{ sql: "UPDATE budgets SET account_ids = '[]'", params: [] }]);
    await client.transaction(deleteAccountStatements(account, null, utcMillis(9000), 'g2'));
    expect(await listAllBinItems(client)).toHaveLength(1);
  });
});
