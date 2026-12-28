import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { buildFormattingValue, FormattingContext } from '@/components/domain';
import { saveKeys, type Statement } from '@/db';
import {
  accountStatement,
  entrySeed,
  loanStatement,
  testAccount,
  testEntry,
  testLoan,
  wrapperFor,
} from '@/db/testing';
import { openBinDatabase } from '@/db/testing/bin-fixture';
import {
  type Account,
  type AccountId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  DEFAULT_FORMATTING_SETTINGS,
  type Entry,
  type EntryId,
  type Loan,
  type MinorUnits,
} from '@/domain';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { vi } from 'vitest';

import { type Elsewhere, LoanDialogHost } from './LoanDialogHost';

const FORMATTING = buildFormattingValue(DEFAULT_FORMATTING_SETTINGS, []);

export const CAD = 'CAD' as CurrencyCode;
export const CHEQUING = 'acc-chq' as AccountId;
/** The counted Category a No-account Loan's payments carry (a starter Category). */
export const COUNTED = 'cat-transport' as CategoryId;

/** Over the first-run seed (CAD, Cash, the Starter Categories): Chequing (CAD), Euro and a closed Old Account (CAD). */
const CHEQUING_ACCOUNT = testAccount({ id: CHEQUING, name: 'Chequing', currency: CAD });
const BASE: readonly Statement[] = [
  accountStatement(CHEQUING_ACCOUNT),
  accountStatement(
    testAccount({ id: 'acc-eur' as AccountId, name: 'Euro', currency: 'EUR' as CurrencyCode }),
  ),
  accountStatement(testAccount({ id: 'acc-old' as AccountId, name: 'Old', isClosed: true })),
];

/** A Lent Flexible Loan of 1000.00 with a counted Category; override any field. */
export const lent = (over: Partial<Loan> = {}): Loan =>
  testLoan({ countedCategoryId: COUNTED, ...over });

/** A Lent Installments Loan of 1000.00: four monthly Installments of 250.00 from 10 Jan 2027. */
export const installments = (over: Partial<Loan> = {}): Loan =>
  lent({
    planKind: 'installments',
    installmentCount: 4,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: '2027-01-10' as CivilDate,
    ...over,
  });

/** A Borrowed Flexible Account Loan of 10,000.00 from Chequing, with no interest Category yet. */
export const accountLoan = (over: Partial<Loan> = {}): Loan =>
  testLoan({
    direction: 'borrowed',
    principal: 1000000 as MinorUnits,
    startMode: 'account',
    accountId: CHEQUING,
    ...over,
  });

/** A posted payment already on the Loan. */
export const paidRow = (loan: Loan, amount: number): Statement[] =>
  entrySeed([
    testEntry({
      id: 'paid-1' as EntryId,
      kind: 'loan-payment',
      direction: loan.direction === 'lent' ? 'inflow' : 'outflow',
      loanId: loan.id,
      accountId: null,
      categoryId: COUNTED,
      amount: amount as MinorUnits,
    }),
  ]);

/** The Loan, its Principal row and, for an Installments Loan, four waiting Installments of 250.00. */
export function loanSeed(loan: Loan): Statement[] {
  const lentOut = loan.direction === 'lent';
  const row = (over: Partial<Entry>) =>
    testEntry({
      accountId: null,
      categoryId: null,
      loanId: loan.id,
      currency: loan.currency,
      bookId: loan.bookId,
      ...over,
    });
  const principal = row({
    id: 'principal-1' as EntryId,
    kind: 'loan-principal',
    direction: lentOut ? 'outflow' : 'inflow',
    amount: loan.principal,
    occurredOn: '2026-12-01' as CivilDate,
  });
  const waiting = (loan.planKind === 'installments' ? ['01', '02', '03', '04'] : []).map((month) =>
    row({
      id: `waiting-${month}` as EntryId,
      kind: 'loan-payment',
      direction: lentOut ? 'inflow' : 'outflow',
      status: 'scheduled',
      categoryId: loan.countedCategoryId,
      amount: 25000 as MinorUnits,
      occurredOn: `2027-${month}-10` as CivilDate,
    }),
  );
  return [loanStatement(loan), ...entrySeed([principal, ...waiting])];
}

interface Seeds {
  /** Rows saved after the Loan, such as earlier payments. */
  after?: readonly Statement[];
  /** Rows saved before the Loan, such as its Book. */
  before?: readonly Statement[];
  /** Leave the Loan out of the database, so the dialog cannot load it. */
  absent?: boolean;
  /** Gets the reading client before anything is drawn, to slow or break its reads. */
  onClient?: (client: Awaited<ReturnType<typeof openBinDatabase>>['client']) => void;
}

/**
 * Opens one Loan amount dialog over a real in-memory database: the base seed, `before` (what the Loan
 * needs, such as a Book), the Loan with its rows, then `after` (payments). `stop` ends the Save
 * Tracker, so every later write is refused.
 */
export async function openLoanDialog(
  mode: 'pay' | 'more',
  loan: Loan,
  { after = [], before = [], absent = false, onClient }: Seeds = {},
) {
  const seed = [...BASE, ...before, ...(absent ? [] : loanSeed(loan)), ...after];
  const database = await openBinDatabase();
  const seeded = await database.tracker.write(saveKeys.preference('seed'), [...seed]);
  if (!seeded.saved) throw new Error('test seed was not saved');
  let closeAccount: ((account: Account) => Promise<unknown>) | null = null;
  const elsewhere: Elsewhere = (close) => {
    closeAccount = close;
  };
  const router = createMemoryRouter([
    { path: '/', element: <LoanDialogHost mode={mode} loan={loan} elsewhere={elsewhere} /> },
  ]);
  const Providers = wrapperFor(database);
  /** One raw change saved through the Save Tracker, which nothing re-reads. */
  const saveRaw = async (sql: string, params: string[]) => {
    const done = await database.tracker.write(saveKeys.preference('raw'), [{ sql, params }]);
    if (!done.saved) throw new Error(`not saved: ${sql}`);
  };
  onClient?.(database.client);
  render(
    <Providers>
      <TooltipProvider>
        <FormattingContext.Provider value={FORMATTING}>
          <RouterProvider router={router} />
        </FormattingContext.Provider>
        <Toaster />
      </TooltipProvider>
    </Providers>,
  );
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  return {
    user,
    dialog: (name: string) => screen.findByRole('dialog', { name }),
    /** Changes the database behind the app's back. */
    write: (statements: readonly Statement[]) =>
      database.tracker.write(saveKeys.preference('loan-test'), [...statements]),
    stop: () => {
      database.tracker.stop();
    },
    /** Every later Entry write fails, so the Save Tracker keeps it and retries. */
    breakWrites: () =>
      saveRaw(
        "CREATE TRIGGER no_entries BEFORE INSERT ON entries BEGIN SELECT RAISE(ABORT, 'broken'); END",
        [],
      ),
    /** Chequing is closed in the Accounts screen while the dialog is open. */
    closeChequing: async () => {
      if (closeAccount === null) throw new Error('the Accounts close is not ready');
      await closeAccount(CHEQUING_ACCOUNT);
    },
    /** The Loan is archived behind the dialog's back: only the write reads it again. */
    archiveUnseen: () => saveRaw('UPDATE loans SET is_archived = 1 WHERE id = ?', [loan.id]),
    /** The interest Category the Loan has stored. */
    loanCategory: async () => {
      const [row] = await database.client.query<{ interest_category_id: string | null }>(
        'SELECT interest_category_id FROM loans WHERE id = ?',
        [loan.id],
      );
      return row?.interest_category_id;
    },
    /** Every row of the Loan, oldest first. */
    rows: () =>
      database.client.query<{
        kind: string;
        status: string;
        amount: number;
        loan_interest_amount: number | null;
        occurred_on: string;
        account_id: string | null;
        category_id: string | null;
        book_id: string;
      }>(
        `SELECT kind, status, amount, loan_interest_amount, occurred_on, account_id, category_id, book_id FROM entries
         WHERE loan_id = ? ORDER BY occurred_on, id`,
        [loan.id],
      ),
  };
}
