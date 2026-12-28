import {
  type CivilDate,
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
  HOME_BOOK_ID,
  type Loan,
  type LoanId,
  type MinorUnits,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { LOAN_EDIT_COLUMNS, loanEditParams } from '../repositories/loan-row';
import { placeholders } from '../repositories/sql-fragment';
import { testEntry } from './entry-fixture';

/** A valid open pinned Lent Flexible Loan of 1000.00 CAD from no account; override any field. */
export function testLoan(overrides: Partial<Loan> = {}): Loan {
  return {
    id: 'loan-1' as LoanId,
    name: 'Loan to Sam',
    direction: 'lent',
    principal: 100000 as MinorUnits,
    currency: 'CAD' as CurrencyCode,
    bookId: HOME_BOOK_ID,
    startMode: 'none',
    accountId: null,
    planKind: 'flexible',
    installmentCount: null,
    intervalCount: null,
    intervalUnit: null,
    firstDueDate: null,
    monthlyPayment: null,
    monthlyPaymentIsManual: false,
    countedCategoryId: null,
    interestCategoryId: null,
    installmentPaymentAmount: null,
    source: null,
    product: null,
    note: null,
    targetDate: null,
    colour: null,
    icon: null,
    emoji: null,
    archivedInstallmentCount: null,
    isPinned: true,
    isArchived: false,
    sortOrder: 0,
    ...overrides,
  };
}

/**
 * One insert that stores the Loan exactly as given, for tests that need it already saved. Unlike a
 * real create it keeps `sortOrder` and writes no Principal row. Stored stamps are 0.
 */
export function loanStatement(loan: Loan): Statement {
  return {
    sql: `INSERT INTO loans (id, ${LOAN_EDIT_COLUMNS.join(', ')}, is_archived, sort_order,
        created_at, updated_at)
      VALUES (?, ${placeholders(LOAN_EDIT_COLUMNS.length)}, ?, ?, 0, 0)`,
    params: [loan.id, ...loanEditParams(loan), loan.isArchived ? 1 : 0, loan.sortOrder],
  };
}

/** One Posted Loan row of `kind` for `loanId` on 1 Dec 2026 (the first Principal row, or a payment); override any field. */
export function loanRow(
  id: string,
  loanId: LoanId,
  kind: 'loan-principal' | 'loan-payment' | 'loan-forgiveness',
  cents: number,
  overrides: Partial<Entry> = {},
): Entry {
  return testEntry({
    id: id as EntryId,
    kind,
    loanId,
    categoryId: null,
    amount: cents as MinorUnits,
    occurredOn: '2026-12-01' as CivilDate,
    ...overrides,
  });
}

/**
 * Turns the Loan `loanId` into an Account Loan with an interest Category, and its waiting
 * Installment `rowId` into one of 296.67 with 46.67 of interest, paid from Cash.
 */
export const installmentInterestStatements = (loanId: string, rowId: string): Statement[] => [
  {
    sql: `UPDATE loans SET start_mode = 'account', account_id = ?,
      interest_category_id = 'cat-other-expense' WHERE id = ?`,
    params: [DEFAULT_ACCOUNT_ID, loanId],
  },
  {
    sql: `UPDATE entries SET amount = 29667, loan_interest_amount = 4667,
      category_id = 'cat-other-expense', account_id = ? WHERE id = ?`,
    params: [DEFAULT_ACCOUNT_ID, rowId],
  },
];
