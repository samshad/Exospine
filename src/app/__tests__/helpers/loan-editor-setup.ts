import { type Database, type Statement } from '@/db';
import { createLoanStatements } from '@/db/repositories/loan-writes-repository';
import {
  accountStatement,
  categorySeed,
  entrySeed,
  testAccount,
  testCategory,
  testEntry,
} from '@/db/testing';
import { testLoan } from '@/db/testing/loan-fixture';
import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  type EntryId,
  type Loan,
  utcMillis,
} from '@/domain';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { controlledStart } from './controlled-start';
import { ONBOARDED, renderApp } from './render-app';

export const MAIN = testAccount({ id: 'acc-main' as AccountId, name: 'Main' });
export const INCOME = testCategory({
  id: 'cat-in' as CategoryId,
  name: 'Repayments',
  kind: 'income',
});
export const INCOME_TWO = testCategory({
  id: 'cat-in2' as CategoryId,
  name: 'Gifts back',
  kind: 'income',
});
export const START = '2026-12-01' as CivilDate;

let counter = 0;
const nextId = () => `seed-${String((counter += 1))}` as EntryId;

/** A saved Loan as the app writes it: the Loan, its Principal row and its waiting Installments. */
export function savedLoan(overrides: Partial<Loan> = {}): Statement[] {
  const loan = testLoan({
    id: 'loan-1' as Loan['id'],
    name: 'Loan to Sam',
    startMode: 'none',
    countedCategoryId: INCOME.id,
    ...overrides,
  });
  return createLoanStatements(loan, START, nextId, utcMillis(1));
}

/** A Posted Loan Payment row on loan-1. */
export const paymentSeed = (amount: number, id = 'pay-1') =>
  entrySeed([
    testEntry({
      id: id as EntryId,
      kind: 'loan-payment',
      loanId: 'loan-1',
      accountId: MAIN.id,
      categoryId: INCOME.id,
      amount: amount as never,
      occurredOn: '2026-12-05' as CivilDate,
    }),
  ]);

export const CATALOG: readonly Statement[] = [
  accountStatement(MAIN),
  ...categorySeed([INCOME, INCOME_TWO]),
];

/** Opens the app at `path` with the Loan seed; `database()` gives the open database for read-backs. */
export function openLoanEditor(path: string, seed: readonly Statement[] = []) {
  const c = controlledStart([...ONBOARDED, ...CATALOG, ...seed]);
  let database: Database | null = null;
  const { router } = renderApp({
    path,
    from: '/plan/loans',
    start: async () => {
      const result = await c.start();
      if (result.kind === 'ready') database = result.database;
      return result;
    },
  });
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const rows = async () => {
    if (database === null) throw new Error('database not open');
    return database.client.query<{
      kind: string;
      status: string;
      amount: number;
      occurred_on: string;
      category_id: string | null;
    }>(
      `SELECT kind, status, amount, occurred_on, category_id FROM entries
       WHERE loan_id = (SELECT id FROM loans LIMIT 1) ORDER BY occurred_on, kind, amount`,
    );
  };
  const loans = async () => {
    if (database === null) throw new Error('database not open');
    return database.client.query<{ name: string; target_date: string | null; book_id: string }>(
      'SELECT * FROM loans ORDER BY created_at',
    );
  };
  return { c, user, rows, loans, router };
}

export const dialog = (name: string) => screen.findByRole('dialog', { name });
