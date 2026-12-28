/**
 * #707: a borrowed account Loan `l1` typed as $50,000.00 into Bank, its editor, and what is stored.
 */
import type { Statement } from '@/db';
import { createLoanStatements } from '@/db/repositories/loan-writes-repository';
import { testLoan } from '@/db/testing';
import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  type EntryId,
  type Loan,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { openLoanEdit } from './loan-edit-app';

export const AMOUNT = 'Loan amount';

/** Four monthly Installments from 5 Jan 2027. */
export const FOUR: Partial<Loan> = {
  planKind: 'installments',
  installmentCount: 4,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: '2027-01-05' as CivilDate,
  monthlyPayment: 1250000 as MinorUnits,
};

export function accountLoanSeed(overrides: Partial<Loan> = {}): Statement[] {
  let count = 0;
  return createLoanStatements(
    testLoan({
      id: 'l1' as LoanId,
      name: 'Car loan',
      direction: 'borrowed',
      principal: 5000000 as MinorUnits,
      startMode: 'account',
      accountId: 'acc-bank' as AccountId,
      countedCategoryId: 'cat-transport' as CategoryId,
      ...overrides,
    }),
    '2026-12-01' as CivilDate,
    () => `s${String((count += 1))}` as EntryId,
    utcMillis(1),
  );
}

interface Query {
  query: <T extends Record<string, string | number | null>>(sql: string) => Promise<T[]>;
}

/** The Loan, its start rows and its waiting Installments as stored. */
export async function stored(app: Query) {
  const loans = await app.query<{ principal: number }>(
    `SELECT principal FROM loans WHERE id = 'l1'`,
  );
  const starts = await app.query<{ amount: number; occurred_on: string }>(
    `SELECT amount, occurred_on FROM entries WHERE loan_id = 'l1' AND kind = 'loan-principal'`,
  );
  const waiting = await app.query<{ amount: number }>(
    `SELECT amount FROM entries WHERE loan_id = 'l1' AND status = 'scheduled'`,
  );
  return {
    principal: loans[0]?.principal,
    starts: starts.map((row) => [row.amount, row.occurred_on]),
    waiting: waiting.map((row) => row.amount),
  };
}

/** What `stored` reads for a Loan of `principal` cents with these waiting Installments. */
export const holding = (principal: number, waiting: number[]) => ({
  principal,
  starts: [[principal, '2026-12-01']],
  waiting,
});

/** Every row of the Loan with its stamp, so a second write of any of them shows. */
export const stamps = (app: Query) =>
  app.query(
    `SELECT id, amount, updated_at FROM entries WHERE loan_id = 'l1'
     UNION ALL SELECT id, principal, updated_at FROM loans WHERE id = 'l1' ORDER BY 1`,
  );

export const openAccountLoan = (overrides: Partial<Loan> = {}, more: Statement[] = []) =>
  openLoanEdit([...accountLoanSeed(overrides), ...more]);
