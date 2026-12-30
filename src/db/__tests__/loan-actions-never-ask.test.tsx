import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  type AccountId,
  type BookId,
  type CategoryId,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  type LoanId,
} from '@/domain';

import type { DbClient, Statement } from '../client/db-client';
import { type FiledQuestionPort, FiledQuestionProvider } from '../hooks/filed-question-port';
import { useCorrectBalance } from '../hooks/use-correct-balance';
import { useForgiveLoan, useLendMore, useRespreadLoan } from '../hooks/use-forgive-respread';
import { usePayLoan } from '../hooks/use-loan-actions';
import { useArchiveLoan, useCreateLoan, useRestoreLoan } from '../hooks/use-loan-writes';
import { useSaveTransfer } from '../hooks/use-transfer-writes';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import type { Database } from '../startup/start-database';
import { startDatabase } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { date, INSTALLMENTS, LOAN, TODAY } from './loan-action-setup';

const SHOP = testBook({ id: 'shop' as BookId, name: 'Shop' });
const SALARY = 'cat-salary' as CategoryId;
const FLEXIBLE = testLoan({ bookId: SHOP.id, countedCategoryId: SALARY });
const PLANNED = testLoan({ ...INSTALLMENTS, bookId: SHOP.id, countedCategoryId: SALARY });
/** A row has a Side, and so can be covered by a filing, only when its Category exists. */
const CATEGORIES = [
  testCategory({ id: SALARY, name: 'Salary', kind: 'income' }),
  testCategory({ id: 'cat-transport' as CategoryId, name: 'Transport' }),
];

let started: Database | null = null;
afterEach(() => {
  started?.tracker.stop();
  started = null;
});

/**
 * A database whose one filing covers today and the Loan's Book. `asked` answers yes to any filed
 * question. `filingReads()` counts the reads of the filings: a write that names its rows reads them.
 */
async function open(loan = FLEXIBLE, seed: readonly Statement[] = []) {
  const db: DbClient = await createMemoryClient();
  let reads = 0;
  const counting: DbClient = {
    query: (sql, params) => {
      if (sql.includes('FROM tax_filings')) reads += 1;
      return db.query(sql, params);
    },
    transaction: (statements: readonly Statement[]) => db.transaction(statements),
    close: () => db.close(),
  };
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: () => Promise.resolve(counting),
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  started = result.database;
  let n = 0;
  const nextId = () => `s${String((n += 1))}` as EntryId;
  const filing = testTaxFiling('dec', {
    periodStart: date('2026-12-01'),
    periodEnd: date('2027-01-31'),
  });
  await db.transaction([
    ...bookSeed([SHOP]),
    ...categorySeed(CATEGORIES),
    // First run makes it, not the schema; a balance is corrected only on an open Account.
    accountStatement(testAccount({ id: DEFAULT_ACCOUNT_ID })),
    taxFilingStatement(filing),
    ...createLoanStatements(loan, date('2026-12-01'), nextId, 1 as never),
    ...seed,
  ]);
  reads = 0;
  const asked = vi.fn<FiledQuestionPort>().mockResolvedValue(true);
  const Database = wrapperFor(result.database);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <FiledQuestionProvider value={asked}>
      <Database>{children}</Database>
    </FiledQuestionProvider>
  );
  const hook = <T,>(use: () => T) => renderHook(use, { wrapper }).result;
  const count = async (sql: string) => (await db.query(sql)).length;
  /** Every stored Loan and Entry, to tell whether a write happened. */
  const stored = () =>
    Promise.all(
      ['loans', 'entries'].map((table) => db.query(`SELECT * FROM ${table} ORDER BY id`)),
    );
  return { hook, count, stored, asked, filingReads: () => reads };
}

const POSTED = "SELECT id FROM entries WHERE status = 'posted'";
const half = (id: string, direction: 'inflow' | 'outflow') =>
  testEntry({
    id: id as EntryId,
    kind: 'transfer',
    transferGroup: 'g',
    accountId: `acc-${id}` as AccountId,
    bookId: SHOP.id,
    direction,
    categoryId: null,
    occurredOn: TODAY,
  });

type App = Awaited<ReturnType<typeof open>>;
const expectNeverAsked = ({ asked, filingReads }: App) => {
  expect(filingReads()).toBe(0);
  expect(asked).not.toHaveBeenCalled();
};
/** Mounts the write's hook, then hands back the call, so it runs inside its own `act`. */
type Write = (app: App) => () => Promise<unknown>;
const more: Write = ({ hook }) => {
  const lend = hook(useLendMore);
  return () =>
    lend.current.mutateAsync({
      loanId: LOAN,
      seen: null,
      amount: 500,
      date: TODAY,
      accountId: null,
    });
};

describe('writes that never ask about a filed return', () => {
  it.each<[string, typeof FLEXIBLE, Write]>([
    ['lend more', FLEXIBLE, more],
    ['borrow more', { ...FLEXIBLE, direction: 'borrowed' }, more],
    [
      'forgive',
      FLEXIBLE,
      ({ hook }) => {
        const forgive = hook(useForgiveLoan);
        return () =>
          forgive.current.mutateAsync({
            loanId: LOAN,
            seen: null,
            date: TODAY,
            categoryId: 'cat-transport' as CategoryId,
            left: FLEXIBLE.principal,
          });
      },
    ],
    [
      'respread',
      PLANNED,
      ({ hook }) => {
        const respread = hook(useRespreadLoan);
        return () => respread.current.mutateAsync({ loanId: LOAN, firstOn: TODAY });
      },
    ],
    [
      'archive a Loan',
      PLANNED,
      ({ hook }) => {
        const archive = hook(useArchiveLoan);
        return () => archive.current.mutateAsync(LOAN);
      },
    ],
    [
      'restore a Loan',
      PLANNED,
      ({ hook }) => {
        const restore = hook(useRestoreLoan);
        return () => restore.current.mutateAsync({ loanId: LOAN, firstOn: TODAY, withPlan: false });
      },
    ],
    [
      'a new Loan',
      FLEXIBLE,
      ({ hook }) => {
        const create = hook(useCreateLoan);
        return () =>
          create.current.mutateAsync({
            loan: { ...FLEXIBLE, id: 'loan-2' as LoanId },
            startOn: TODAY,
          });
      },
    ],
    [
      'Correct balance',
      FLEXIBLE,
      ({ hook }) => {
        const correct = hook(useCorrectBalance);
        return () =>
          correct.current.mutateAsync({
            entry: testEntry({
              id: 'fix' as EntryId,
              kind: 'balance-correction',
              bookId: SHOP.id,
              categoryId: null,
              occurredOn: TODAY,
            }),
            seen: 0,
          });
      },
    ],
    [
      'a Transfer',
      FLEXIBLE,
      ({ hook }) => {
        const save = hook(useSaveTransfer);
        return () =>
          save.current.mutateAsync({
            kind: 'create',
            halves: [half('a', 'outflow'), half('b', 'inflow')],
            next: [],
          });
      },
    ],
  ])('%s', async (_, loan, write) => {
    const app = await open(
      loan,
      _ === 'restore a Loan' ? [{ sql: 'UPDATE loans SET is_archived = 1', params: [] }] : [],
    );
    const before = await app.stored();
    const run = write(app);
    await act(async () => {
      await run();
    });
    expectNeverAsked(app);
    expect(await app.stored()).not.toEqual(before);
  });

  const pay = { loanId: LOAN, seen: null, date: TODAY, today: TODAY, accountId: null };

  it('the positive control: a payment reads the filings, asks once and is written', async () => {
    const app = await open();
    const before = await app.count(POSTED);
    const payment = app.hook(usePayLoan);
    await act(async () => {
      await payment.current.mutateAsync({ ...pay, amount: 500, paying: null });
    });
    expect(app.filingReads()).toBeGreaterThan(0);
    expect(app.asked).toHaveBeenCalledTimes(1);
    expect(await app.count(POSTED)).toBe(before + 1);
  });

  it('a payment that finds its Installment already paid', async () => {
    const app = await open(PLANNED);
    const before = await app.stored();
    const payment = app.hook(usePayLoan);
    await act(async () => {
      await payment.current.mutateAsync({
        ...pay,
        amount: 25000,
        paying: 'gone' as EntryId,
        exact: true,
      });
    });
    expectNeverAsked(app);
    expect(await app.stored()).toEqual(before);
  });

  it('a refused payment', async () => {
    const app = await open(FLEXIBLE);
    const before = await app.stored();
    const payment = app.hook(usePayLoan);
    let kind = '';
    await act(async () => {
      kind = (await payment.current.mutateAsync({ ...pay, amount: 999999999, paying: null })).kind;
    });
    expect(kind).toBe('refused');
    expectNeverAsked(app);
    expect(await app.stored()).toEqual(before);
  });
});
