import {
  type BookId,
  type CivilDate,
  type CurrencyCode,
  type FiledQuestion,
  type Loan,
  type LoanId,
  type MinorUnits,
  NO_TAX_FIELDS,
  parseTaxRate,
  type StartTax,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { vi } from 'vitest';

import type { DbClient, SqlValue, Statement } from '../client/db-client';
import { FiledQuestionProvider } from '../hooks/filed-question-port';
import { useCreateLoan } from '../hooks/use-loan-writes';
import { useSaveLoan } from '../hooks/use-save-loan';
import { getLoan } from '../repositories/loans-repository';
import { startDatabase } from '../startup/start-database';
import type { TabOwnership } from '../tabs/tab-ownership';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';
import { financedLoan, START } from './financed-tax-setup';
import { COSTS, STUDIO } from './tax-gap-setup';

export { financedLoan, START, STUDIO };

export const BAKERY = 'bakery' as BookId;
export const AMOUNT = 115000 as MinorUnits;

const rate = parseTaxRate('15');
if (!rate.ok) throw new Error('bad rate');
export const RATE = rate.value;

/** 150.00 typed by hand. */
export const byHand = (cents = 15000): StartTax => ({
  ...NO_TAX_FIELDS,
  taxAmount: cents as MinorUnits,
  taxIsManual: true,
});

/** 150.00 worked out from a 15% rate. */
export const fromRate = (cents = 15000): StartTax => ({
  ...NO_TAX_FIELDS,
  taxLabel: 'HST',
  taxRate: RATE,
  taxAmount: cents as MinorUnits,
});

export interface TaxRow extends Record<string, SqlValue> {
  amount: number;
  tax_amount: number | null;
  tax_rate: number | null;
  tax_label: string | null;
  tax_is_manual: number;
  book_id: string;
  account_id: string | null;
  direction: string;
  occurred_on: string;
}

/** The start row of the Loan as stored: the earliest live Principal row. */
export async function storedStart(client: DbClient, loanId: LoanId): Promise<TaxRow> {
  const rows = await client.query<TaxRow>(
    `SELECT amount, tax_amount, tax_rate, tax_label, tax_is_manual, book_id, account_id,
       direction, occurred_on FROM entries
     WHERE loan_id = ? AND kind = 'loan-principal' ORDER BY occurred_on, created_at, id`,
    [loanId],
  );
  const [first] = rows;
  if (first === undefined) throw new Error('no start row');
  return first;
}

/** The app with a second Business Book, "Change a filed return?" answered by `ask`, and `more`. */
export async function openSaveApp(more: readonly Statement[] = []) {
  const client = await createMemoryClient();
  /**
   * `failing` refuses every write; `loseAnswer` lands the next one and then throws; `blind` lets no
   * read answer after the next write; `first` runs just before that write, as another tab would.
   * `writes` counts the batches that landed.
   */
  const disk = {
    failing: false,
    loseAnswer: false,
    blind: false,
    unreadable: false,
    first: [] as readonly Statement[],
    writes: 0,
  };
  let handOver = () => Promise.resolve();
  const ownership: TabOwnership = {
    ...fixedOwnership(),
    onYieldRequested: (handler) => {
      handOver = handler;
    },
  };
  const counts = createMemoryStorage();
  // A closed tab writes no more, but the test still looks into the storage.
  let closed = false;
  const tab: DbClient = {
    query: (sql, params) =>
      disk.unreadable ? Promise.reject(new Error('no read')) : client.query(sql, params),
    transaction: async (statements) => {
      if (closed) throw new Error('closed');
      if (disk.failing) throw new Error('disk busy');
      const lose = disk.loseAnswer;
      disk.loseAnswer = false;
      if (disk.first.length > 0) await client.transaction(disk.first);
      disk.first = [];
      await client.transaction(statements);
      disk.writes += 1;
      disk.unreadable = disk.blind;
      disk.blind = false;
      if (lose) throw new Error('answer lost');
    },
    close: () => {
      closed = true;
      return Promise.resolve();
    },
  };
  const database = await openBinDatabase(() => Promise.resolve(tab), ownership, counts);
  await writeBin(database, [
    ...bookSeed([
      testBook({ id: STUDIO, name: 'Studio' }),
      testBook({ id: BAKERY, name: 'Bakery', sortOrder: 2 }),
    ]),
    ...categorySeed([testCategory({ id: COSTS, name: 'Costs', kind: 'expense' })]),
    ...more,
  ]);
  const ask = vi.fn<(question: FiledQuestion) => Promise<boolean>>().mockResolvedValue(true);
  const Wrapper = wrapperFor(database);
  const late: unknown[] = [];
  const { result } = renderHook(
    () => ({
      create: useCreateLoan(),
      save: useSaveLoan(
        (r) => late.push(r),
        () => late.push({ kind: 'unchecked' }),
      ),
    }),
    {
      wrapper: ({ children }) =>
        createElement(Wrapper, {
          children: createElement(FiledQuestionProvider, { value: ask }, children),
        }),
    },
  );
  const create = (loan: Loan, tax?: StartTax, startOn: CivilDate = START) =>
    act(() =>
      result.current.create.mutateAsync({ loan, startOn, ...(tax !== undefined && { tax }) }),
    );
  /** The edit of `loan` as the form sends it; `tax` left out, as the form of today does. */
  const save = (loan: Loan, tax?: StartTax, startOn: CivilDate = START, startRowId?: string) =>
    act(() =>
      result.current.save.mutateAsync({
        loan,
        startOn,
        ...(tax !== undefined && { tax }),
        ...(startRowId !== undefined && { startRowId }),
      }),
    );
  const start = (loanId: LoanId = financedLoan().id) => storedStart(client, loanId);
  const loanNow = async (loanId: LoanId = financedLoan().id) => {
    const found = await getLoan(client, loanId);
    if (found === null) throw new Error('no loan');
    return found.loan;
  };
  /** The app opened again on the same storage, as after a closed tab. */
  const reopen = () =>
    startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient: () => Promise.resolve(client),
      requestPersistence: () => Promise.resolve(),
      storage: counts.otherTab(),
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
  return {
    database,
    reopen,
    /** The tab is closed: it writes no more. */
    closeTab: () => tab.close(),
    /** This tab's answer to "Use here" in another tab. */
    handOver: () => act(() => handOver()),
    client,
    tracker: database.tracker,
    disk,
    write: (statements: readonly Statement[]) => writeBin(database, statements),
    ask,
    create,
    save,
    start,
    loanNow,
    late,
  };
}

export const inCurrency = (currency: string): Loan =>
  financedLoan({ currency: currency as CurrencyCode });
