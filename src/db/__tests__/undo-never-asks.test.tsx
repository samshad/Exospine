import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  type BookId,
  type CategoryId,
  type CivilDate,
  EMPTY_CLOSE_PLAN,
  type EntryId,
  type GoalId,
  type LoanId,
  type MinorUnits,
  planLevelMove,
  planResolution,
  RESOLUTION_FIELDS,
  type SavedReportId,
  type TaxRate,
  type TaxRateId,
  type TaxRateRecord,
  utcMillis,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { type FiledQuestionPort, FiledQuestionProvider } from '../hooks/filed-question-port';
import { useMergeAccounts } from '../hooks/use-account-merge';
import {
  useCloseAccount,
  useDeleteAccount,
  useUndoCloseAccount,
  useUndoDeleteAccount,
} from '../hooks/use-account-writes';
import {
  useArchiveBook,
  useDeleteBook,
  useUndoArchiveBook,
  useUndoDeleteBook,
} from '../hooks/use-book-writes';
import { useDeleteBudget, useUndoDeleteBudget } from '../hooks/use-budget-writes';
import { useBulkCopy, useUndoBulkCopy } from '../hooks/use-bulk-copy-writes';
import { useBulkEdit, useUndoBulkEdit } from '../hooks/use-bulk-edit-writes';
import { useMergeCategory } from '../hooks/use-category-merge';
import { useArchiveCategory, useUndoArchiveCategory } from '../hooks/use-category-writes';
import { useSaveCategory } from '../hooks/use-save-category';
import { useDeleteEntry, useUndoGroup } from '../hooks/use-delete-writes';
import { useDeleteGoal, useUndoDeleteGoal } from '../hooks/use-goal-delete';
import { useLendMore } from '../hooks/use-forgive-respread';
import { useUndoLoanAction } from '../hooks/use-loan-actions';
import { useDeleteLoan, useUndoDeleteLoan } from '../hooks/use-loan-delete';
import { useResolve, useUndoResolution } from '../hooks/use-resolution-writes';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { useDeleteSavedReport, useUndoDeleteSavedReport } from '../hooks/use-saved-report-delete';
import { useDeleteTaxRate, useUndoDeleteTaxRate } from '../hooks/use-tax-rate-delete';
import {
  useArchiveTaxRate,
  useCreateTaxRate,
  useUndoArchiveTaxRate,
} from '../hooks/use-tax-rate-writes';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import type { Database } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { binAccount, openBinDatabase } from '../testing/bin-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { testLoan } from '../testing/loan-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { seedReportsWith } from '../testing/saved-report-fixture';
import { entrySeed } from '../testing/seeds';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';

const DATE = '2026-08-10' as CivilDate;
const SHOP = testBook({ id: 'shop' as BookId, name: 'Shop' });
/** A second Business Book with nothing in it, so it can be deleted. */
const SPARE = testBook({ id: 'spare' as BookId, name: 'Spare' });
const SALARY = 'cat-salary' as CategoryId;
const main = (id: string) => testCategory({ id: id as CategoryId, name: id });
const FOOD = main('food');
const SNACKS = main('snacks');
const BIZ = binAccount('biz');
const OTHER = binAccount('other');
const RATE: TaxRateRecord = {
  id: 'hst' as TaxRateId,
  name: 'HST',
  label: 'HST',
  rate: 13000 as TaxRate,
  isDefault: false,
  isArchived: false,
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
};
const LOAN = testLoan({ id: 'loan-1' as LoanId, bookId: SHOP.id, countedCategoryId: SALARY });

/** A Posted Shop sale in the filed quarter, on the Account `biz` unless `over` says otherwise. */
const SALE = testEntry({
  id: 's1' as EntryId,
  bookId: SHOP.id,
  categoryId: SALARY,
  direction: 'inflow',
  accountId: BIZ.id,
  occurredOn: DATE,
  amount: 11300 as MinorUnits,
});

let started: Database | null = null;
afterEach(() => {
  started?.tracker.stop();
  started = null;
});

/**
 * The covered sale plus `seed`, with no filing yet and no `FiledQuestionProvider` unless `ask` is
 * given. `file()` then files Q3 2026; `filingReads()` counts the reads of the filings since.
 */
async function open(seed: readonly Statement[] = [], ask?: FiledQuestionPort) {
  const database = await openBinDatabase();
  started = database;
  const { client, tracker } = database;
  await tracker.write('entry:seed-undo', [
    ...bookSeed([SHOP, SPARE]),
    accountStatement(testAccount(BIZ)),
    accountStatement(testAccount(OTHER)),
    ...categorySeed([FOOD, SNACKS]),
    ...entrySeed([SALE]),
    ...seed,
  ]);
  let reads = 0;
  const query = client.query.bind(client);
  client.query = (sql, params) => {
    if (sql.includes('FROM tax_filings')) reads += 1;
    return query(sql, params);
  };
  const Database = wrapperFor(database);
  const wrapper = ({ children }: { children: ReactNode }) =>
    ask === undefined ? (
      <Database>{children}</Database>
    ) : (
      <FiledQuestionProvider value={ask}>
        <Database>{children}</Database>
      </FiledQuestionProvider>
    );
  const hook = <T,>(use: () => T) => renderHook(use, { wrapper }).result;
  const file = async () => {
    await tracker.write('entry:seed-filing', [taxFilingStatement(testTaxFiling('q3'))]);
    reads = 0;
  };
  /** Tables these writes change (not the markers), without `updated_at`: a new stamp is no Undo. */
  const stored = () =>
    Promise.all(
      [
        'accounts',
        'books',
        'categories',
        'entries',
        'budgets',
        'goals',
        'loans',
        'tax_rates',
        'saved_reports',
        'recently_deleted',
      ].map(async (table) =>
        (await query(`SELECT * FROM ${table} ORDER BY id`)).map((row) => ({
          ...row,
          updated_at: null,
        })),
      ),
    );
  return { database, client, hook, file, stored, filingReads: () => reads };
}

type App = Awaited<ReturnType<typeof open>>;
/** Does the forward write (nothing is filed yet), then hands back the write under test. */
type Case = (app: App) => Promise<() => Promise<unknown>>;

/** `act` with the value the write resolved to. */
async function done<T>(write: () => Promise<T>): Promise<T> {
  const results: T[] = [];
  await act(async () => {
    results.push(await write());
  });
  return results[0] as T;
}

const ROW = { entry: SALE, accountName: null, categoryName: null };

const UNDOS: [string, readonly Statement[], Case][] = [
  [
    'close an Account',
    [],
    async ({ hook }) => {
      const close = hook(useCloseAccount);
      const undo = hook(useUndoCloseAccount);
      const input = { account: BIZ, primaryId: null, plan: EMPTY_CLOSE_PLAN, viewedBookId: null };
      const result = await done(() => close.current.mutateAsync(input));
      return () =>
        undo.current.mutateAsync({ accountId: BIZ.id, plan: EMPTY_CLOSE_PLAN, ...result });
    },
  ],
  [
    'delete an Account',
    [accountStatement(testAccount(binAccount('unused')))],
    async ({ hook }) => {
      const remove = hook(useDeleteAccount);
      const undo = hook(useUndoDeleteAccount);
      const input = { account: binAccount('unused'), primaryId: null };
      const result = await done(() => remove.current.mutateAsync(input));
      if (result.kind !== 'deleted') throw new Error('not deleted');
      return () => undo.current.mutateAsync(result);
    },
  ],
  [
    'archive a Book',
    [],
    async ({ hook }) => {
      const archive = hook(useArchiveBook);
      const undo = hook(useUndoArchiveBook);
      const result = await done(() => archive.current.mutateAsync({ book: SHOP, accounts: [] }));
      return () => undo.current.mutateAsync({ bookId: SHOP.id, ...result });
    },
  ],
  [
    'delete a Book',
    [],
    async ({ hook }) => {
      const remove = hook(useDeleteBook);
      const undo = hook(useUndoDeleteBook);
      const result = await done(() => remove.current.mutateAsync({ book: SPARE }));
      if (result.kind !== 'deleted') throw new Error('not deleted');
      return () => undo.current.mutateAsync(result);
    },
  ],
  [
    'delete a Budget',
    [budgetStatement(testBudget())],
    async ({ hook }) => {
      const remove = hook(useDeleteBudget);
      const undo = hook(useUndoDeleteBudget);
      const input = { budgetId: testBudget().id };
      const result = await done(() => remove.current.mutateAsync(input));
      if (result.kind !== 'deleted') throw new Error('not deleted');
      return () => undo.current.mutateAsync(result);
    },
  ],
  [
    'bulk copy',
    [{ sql: "UPDATE accounts SET is_closed = 1 WHERE id = 'biz'", params: [] }],
    async ({ hook }) => {
      const copy = hook(useBulkCopy);
      const undo = hook(useUndoBulkCopy);
      const input = { rows: [ROW], targetId: OTHER.id, viewedBookId: SHOP.id };
      const { token } = await done(() => copy.current.mutateAsync(input));
      if (token === null) throw new Error('nothing copied');
      return () => undo.current.mutateAsync(token);
    },
  ],
  [
    'bulk edit',
    [],
    async ({ hook }) => {
      const edit = hook(useBulkEdit);
      const undo = hook(useUndoBulkEdit);
      const input = { rows: [ROW], pick: { action: 'book' as const, bookId: SPARE.id } };
      const { token } = await done(() => edit.current.mutateAsync(input));
      if (token === null) throw new Error('nothing edited');
      return () => undo.current.mutateAsync(token);
    },
  ],
  [
    'archive a Category',
    [],
    async ({ hook }) => {
      const archive = hook(useArchiveCategory);
      const undo = hook(useUndoArchiveCategory);
      const input = { category: FOOD, categories: [FOOD] };
      const plan = await done(() => archive.current.mutateAsync(input));
      return () => undo.current.mutateAsync(plan);
    },
  ],
  [
    'delete an Entry',
    [],
    async ({ hook }) => {
      const remove = hook(useDeleteEntry);
      const undo = hook(useUndoGroup);
      const input = { entry: SALE, categoryName: null };
      const groupId = await done(() => remove.current.mutateAsync(input));
      return () => undo.current.mutateAsync(groupId);
    },
  ],
  [
    'delete a Goal',
    [goalStatement(testGoal({ id: 'g1' as GoalId }))],
    async ({ hook }) => {
      const remove = hook(useDeleteGoal);
      const undo = hook(useUndoDeleteGoal);
      const result = await done(() => remove.current.mutateAsync({ goalId: 'g1' as GoalId }));
      if (result.kind !== 'deleted') throw new Error('not deleted');
      return () => undo.current.mutateAsync(result);
    },
  ],
  [
    'a Loan action',
    createLoanStatements(LOAN, DATE, () => 'p1' as EntryId, utcMillis(1)),
    async ({ hook }) => {
      const lend = hook(useLendMore);
      const undo = hook(useUndoLoanAction);
      const input = { loanId: LOAN.id, seen: null, amount: 500, date: DATE, accountId: null };
      const result = await done(() => lend.current.mutateAsync(input));
      if (result.kind !== 'done') throw new Error('refused');
      return () => undo.current.mutateAsync(result.undo);
    },
  ],
  [
    'delete a Loan',
    createLoanStatements(LOAN, DATE, () => 'p1' as EntryId, utcMillis(1)),
    async ({ hook }) => {
      const remove = hook(useDeleteLoan);
      const undo = hook(useUndoDeleteLoan);
      const result = await done(() => remove.current.mutateAsync({ loanId: LOAN.id }));
      if (result.kind !== 'deleted') throw new Error('not deleted');
      return () => undo.current.mutateAsync(result);
    },
  ],
  [
    'mark paid',
    entrySeed([{ ...SALE, id: 'w1' as EntryId, status: 'scheduled' }]),
    async ({ hook }) => {
      const resolve = hook(useResolve);
      const undo = hook(useUndoResolution);
      const waiting = { ...SALE, id: 'w1' as EntryId, status: 'scheduled' as const };
      const plan = planResolution([waiting], {
        action: 'pay',
        paidOn: DATE,
        amount: null,
        fromNowOn: false,
        nextIds: ['n1' as EntryId],
        nextGroup: null,
        now: utcMillis(1),
      });
      const result = await done(() =>
        resolve.current.mutateAsync({ plans: [plan], fields: RESOLUTION_FIELDS }),
      );
      return () => undo.current.mutateAsync(result.undo);
    },
  ],
  [
    'delete a Saved Report',
    [],
    async ({ database, hook }) => {
      await seedReportsWith((rows) => database.tracker.write('entry:seed-reports', rows), {});
      const remove = hook(useDeleteSavedReport);
      const undo = hook(useUndoDeleteSavedReport);
      const input = { savedReportId: 'live' as SavedReportId };
      const result = await done(() => remove.current.mutateAsync(input));
      if (result.kind !== 'deleted') throw new Error('not deleted');
      return () => undo.current.mutateAsync(result);
    },
  ],
  [
    'delete a Tax Rate',
    [],
    async ({ hook }) => {
      const create = hook(useCreateTaxRate);
      const remove = hook(useDeleteTaxRate);
      const undo = hook(useUndoDeleteTaxRate);
      await done(() => create.current.mutateAsync(RATE));
      const result = await done(() => remove.current.mutateAsync({ taxRate: RATE }));
      if (result.kind !== 'deleted') throw new Error('not deleted');
      return () => undo.current.mutateAsync(result);
    },
  ],
  [
    'archive a Tax Rate',
    [],
    async ({ hook }) => {
      const create = hook(useCreateTaxRate);
      const archive = hook(useArchiveTaxRate);
      const undo = hook(useUndoArchiveTaxRate);
      await done(() => create.current.mutateAsync(RATE));
      await done(() => archive.current.mutateAsync(RATE.id));
      return () => undo.current.mutateAsync(RATE);
    },
  ],
];

const OTHERS: [string, readonly Statement[], Case][] = [
  [
    'an Account merge',
    [],
    ({ hook }) => {
      const merge = hook(useMergeAccounts);
      const input = { source: BIZ, target: OTHER };
      return Promise.resolve(() => merge.current.mutateAsync(input));
    },
  ],
  [
    'a Category merge',
    entrySeed([{ ...SALE, id: 'f1' as EntryId, categoryId: FOOD.id, direction: 'outflow' }]),
    ({ hook }) => {
      const merge = hook(useMergeCategory);
      const input = { source: FOOD, target: SNACKS };
      return Promise.resolve(() => merge.current.mutateAsync(input));
    },
  ],
  [
    'a level move within a Kind',
    entrySeed([{ ...SALE, id: 'f1' as EntryId, categoryId: FOOD.id, direction: 'outflow' }]),
    ({ hook }) => {
      const save = hook(useSaveCategory);
      const move = planLevelMove({ categoryId: FOOD.id, parentId: SNACKS.id }, [FOOD, SNACKS]);
      if (!move.ok) throw new Error(move.error);
      const input = {
        category: { ...FOOD, parentId: SNACKS.id },
        switchesKind: false,
        subcategoryOrder: null,
        move: move.value,
      };
      return Promise.resolve(() => save.current.mutateAsync(input));
    },
  ],
];

describe('writes that never ask about a filed return', () => {
  it.each([
    ...UNDOS.map(([name, seed, write]) => [`Undo: ${name}`, seed, write] as const),
    ...OTHERS,
  ])('%s', async (_, seed, forward) => {
    const app = await open(seed);
    const write = await forward(app);
    await app.file();
    const before = await app.stored();
    await done(write);
    expect(app.filingReads()).toBe(0);
    expect(await app.stored()).not.toEqual(before);
  });

  it('the positive control: a restore of that sale reads the filings, asks once and is written', async () => {
    const ask = vi.fn<FiledQuestionPort>().mockResolvedValue(true);
    const app = await open([], ask);
    const remove = app.hook(useDeleteEntry);
    const restore = app.hook(useRestoreItem);
    const input = { entry: SALE, categoryName: null };
    const groupId = await done(() => remove.current.mutateAsync(input));
    await app.file();
    await done(() => restore.current.mutateAsync({ itemId: `${groupId}:s1` }));
    expect(app.filingReads()).toBeGreaterThan(0);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(await app.client.query('SELECT id FROM entries')).toEqual([{ id: 's1' }]);
  });
});
