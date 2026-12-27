// A Goal, Loan or Budget beside a waiting merge of what it names: it comes back naming the target (#738).
import { act } from '@testing-library/react';
import { expect, it } from 'vitest';

import {
  type AccountId,
  type BookId,
  type BudgetId,
  type CategoryId,
  type DeleteTarget,
  type Entry,
  type EntryId,
  type LoanId,
  type MinorUnits,
} from '@/domain';

import { getBudget } from '../repositories/budgets-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { writeBin } from '../testing/bin-fixture';
import { testBudget } from '../testing/budget-fixture';
import { bookSeed, categorySeed, testBook } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { testGoal } from '../testing/goal-fixture';
import { loanRow, testLoan } from '../testing/loan-fixture';
import { testTaxFiling } from '../testing/tax-filing-fixture';
import { main, waitingDatabase } from './restore-waiting-setup';

const env = waitingDatabase();

const account = (id: string) => testAccount({ id: id as AccountId, name: id });

const a1 = 'a1' as AccountId;
const a = 'a' as CategoryId;

const names = { accountId: a1, categoryId: a };
const goalEntry = testEntry({
  ...names,
  id: 'g-e' as EntryId,
  goalId: 'goal-1',
  status: 'scheduled',
  amount: 500 as MinorUnits,
});
const loanEntries = [
  loanRow('l-p', 'loan-1' as LoanId, 'loan-principal', 1000, { accountId: a1 }),
  loanRow('l-i', 'loan-1' as LoanId, 'loan-payment', 200, { ...names, status: 'scheduled' }),
];
const budgetId = 'budget-1' as BudgetId;

const TARGETS: readonly (readonly [string, string, DeleteTarget, readonly Entry[]])[] = [
  ['Goal', 'goals', { type: 'goal', goal: testGoal(), entries: [goalEntry] }, [goalEntry]],
  ['Loan', 'loans', { type: 'loan', loan: testLoan(), entries: loanEntries }, loanEntries],
  [
    'Budget',
    'budgets',
    {
      type: 'budget',
      budget: testBudget({ accountIds: [a1], includedCategoryIds: [a] }),
      limits: [{ budgetId, categoryId: a, limitAmount: 100 as MinorUnits, limitShare: null }],
      manualEntryIds: [],
      excludedEntryIds: [],
    },
    [],
  ],
];

const seed = () =>
  writeBin(env.database, [
    ...categorySeed([main('a'), main('b')]),
    accountStatement(account('a1')),
    accountStatement(account('a2')),
  ]);

const MERGES = [
  [
    'Account',
    () =>
      env.hooks.current.mergeAccounts.mutateAsync({
        source: account('a1'),
        target: account('a2'),
      }),
  ],
  ['Category', () => env.hooks.current.merge.mutateAsync({ source: main('a'), target: main('b') })],
] as const;

/** Entries that name an Account or a Category that is not there. */
const ORPHANS = `entries WHERE account_id NOT IN (SELECT id FROM accounts)
  OR category_id NOT IN (SELECT id FROM categories)`;

const total = async () =>
  (
    await env.database.client.query<{ n: number }>(
      'SELECT COALESCE(SUM(amount), 0) AS n FROM entries',
    )
  )[0]?.n;

for (const [merged, merge] of MERGES) {
  it.each(TARGETS)(
    `a %s comes back whole beside a waiting merge of its ${merged}`,
    async (_name, table, target, entries) => {
      await seed();
      const item = await env.bin(target);
      await env.waits(merge);
      expect(await env.restore(item)).toMatchObject({ kind: 'restored' });
      expect(await env.count(table)).toBe(1);
      expect(await env.inBin()).toBe(0);
      expect(await env.count('entries')).toBe(entries.length);
      expect(await env.count(ORPHANS)).toBe(0);
      expect(await total()).toBe(entries.reduce((sum, entry) => sum + entry.amount, 0));
    },
  );
}

/** What the lists of the Budget name once the merge and the Restore have landed. */
const LISTS = [
  ['Account', 'included', { accountId: 'a2', categoryId: 'a' }],
  ['Account', 'excluded', { accountId: 'a2', categoryId: 'a' }],
  ['Category', 'included', { accountId: 'a1', categoryId: 'b' }],
  ['Category', 'excluded', { accountId: 'a1', categoryId: 'b' }],
] as const;

it.each(LISTS)(
  'beside a waiting merge of its %s, the lists of a Budget name the target (%s Category)',
  async (merged, side, { accountId, categoryId }) => {
    const included = side === 'included';
    await seed();
    const item = await env.bin({
      type: 'budget',
      budget: testBudget({
        accountIds: [a1],
        includedCategoryIds: included ? [a] : [],
        excludedCategoryIds: included ? [] : [a],
      }),
      limits: included
        ? [{ budgetId, categoryId: a, limitAmount: 100 as MinorUnits, limitShare: null }]
        : [],
      manualEntryIds: [],
      excludedEntryIds: [],
    });
    await env.waits(merged === 'Account' ? MERGES[0][1] : MERGES[1][1]);
    expect(await env.restore(item)).toMatchObject({ kind: 'restored' });
    const stored = await getBudget(env.database.client, budgetId);
    expect(stored?.budget.accountIds).toEqual([accountId]);
    expect(stored?.budget.includedCategoryIds).toEqual(included ? [categoryId] : []);
    expect(stored?.budget.excludedCategoryIds).toEqual(included ? [] : [categoryId]);
    expect(stored?.limits.map((limit) => limit.categoryId)).toEqual(included ? [categoryId] : []);
    expect(await env.count(`accounts WHERE id = '${accountId}'`)).toBe(1);
    expect(await env.count(`categories WHERE id = '${categoryId}'`)).toBe(1);
  },
);

it('the Book of a Tax Filing in Recently Deleted cannot be deleted, so it comes back with it', async () => {
  const book = testBook({ id: 'shop' as BookId, name: 'Shop' });
  await writeBin(env.database, bookSeed([book]));
  const item = await env.bin({
    type: 'tax-filing',
    filing: { ...testTaxFiling('old'), bookId: book.id },
    bookName: book.name,
  });
  const deleted = await act(() => env.hooks.current.deleteBook.mutateAsync({ book }));
  expect(deleted).toMatchObject({ kind: 'refused' });
  expect(await env.restore(item)).toMatchObject({ kind: 'restored' });
  expect(await env.count('tax_filings f JOIN books b ON b.id = f.book_id')).toBe(1);
});

it('a Tax Filing whose Book is gone is refused and stays', async () => {
  const item = await env.bin({
    type: 'tax-filing',
    filing: { ...testTaxFiling('old'), bookId: 'gone' as BookId },
    bookName: 'Shop',
  });
  expect(await env.restore(item)).toMatchObject({ kind: 'refused' });
  expect(await env.count('tax_filings')).toBe(0);
  expect(await env.inBin()).toBe(1);
});
