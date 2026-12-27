// @vitest-environment node
import { type AccountId, type BookId, type CategoryId, type LoanId, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { deleteAccountStatements } from '../repositories/account-delete-repository';
import { getAccountUsage } from '../repositories/account-stats-repository';
import { deleteBookStatements, getBookUsage } from '../repositories/book-delete-repository';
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
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const aid = 'acct' as AccountId;
const book = testBook({ id: 'studio' as BookId });
const food = testCategory({ id: 'food' as CategoryId, name: 'Food' });
const rent = testCategory({ id: 'rent' as CategoryId, name: 'Rent' });
const account = testAccount({ id: aid, name: 'Acct', sortOrder: 0 });

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...bookSeed([book]),
    ...categorySeed([food, rent]),
    accountStatement(account),
  ]);
};
const addLoan = (over: Parameters<typeof testLoan>[0]) =>
  client.transaction([loanStatement(testLoan(over))]);
const isFree = async (ref: Parameters<typeof unusedSql>[0]) => {
  const { sql, params } = unusedSql(ref, 'own');
  return (await client.query<{ free: number }>(`SELECT (${sql}) AS free`, params))[0]?.free === 1;
};

describe('Loan usage counts', () => {
  it('counts an open and an archived Loan for its Account, Book and counted Category, and marks them not free', async () => {
    await open();
    await addLoan({
      id: 'l1' as LoanId,
      accountId: aid,
      bookId: book.id,
      countedCategoryId: food.id,
    });
    await addLoan({ id: 'l2' as LoanId, accountId: aid, isArchived: true });

    expect(await getAccountUsage(client, aid)).toEqual({
      entries: 0,
      budgets: 0,
      loans: 2,
      deletedEntries: 0,
      deletedItems: 0,
    });
    expect(await getBookUsage(client, book.id)).toEqual({
      entries: 0,
      budgets: 0,
      loans: 1,
      taxFilings: 0,
      deletedItems: 0,
    });
    expect(await getCategoryUsage(client, food.id)).toEqual({
      entries: 0,
      budgets: 0,
      loans: 1,
      deletedItems: 0,
    });
    expect((await getCategoryUsage(client, rent.id)).loans).toBe(0);
    expect(await isFree({ accountId: aid })).toBe(false);
    expect(await isFree({ bookId: book.id })).toBe(false);
    expect(await isFree({ categoryId: food.id })).toBe(false);
    expect(await isFree({ categoryId: rent.id })).toBe(true);
  });

  it('refuses to delete the Account, Book and Category a Loan uses, and writes nothing', async () => {
    await open();
    await addLoan({
      id: 'l1' as LoanId,
      accountId: aid,
      bookId: book.id,
      countedCategoryId: food.id,
    });

    await client.transaction(deleteBookStatements(book, utcMillis(9000), 'g1'));
    const target = await getCategoryDeleteTarget(
      client,
      food,
      await listCategories(client),
      await listSavedTitles(client),
    );
    await client.transaction(deleteCategoryStatements(target, utcMillis(9000), 'g2'));
    await client.transaction(deleteAccountStatements(account, null, utcMillis(9000), 'g3'));

    expect(await listAllBinItems(client)).toEqual([]);
    expect((await listCategories(client)).map((c) => c.id)).toContain('food');
  });
});
