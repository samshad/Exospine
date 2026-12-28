import {
  type CategoryId,
  countedCategoryFor,
  type Entry,
  type Loan,
  type LoanId,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { categoryExists, holds } from './loan-guards';
import { SET_STAMP, type SqlFragment, wherePart } from './sql-fragment';

export const countedCategoryChanged = (before: Loan, loan: Loan): boolean =>
  countedCategoryFor(loan) !== countedCategoryFor(before);

export const interestCategoryChanged = (before: Loan, loan: Loan): boolean =>
  loan.interestCategoryId !== before.interestCategoryId;

/**
 * A changed counted Category moves every payment without interest of a No-account Loan (waiting
 * Installments included) to it, in the same write (ADR 0036). A Subcategory link is dropped with it.
 */
export function countedCategoryStatement(loan: Loan, now: UtcMillis): Statement {
  return {
    sql: `UPDATE entries SET category_id = ?, subcategory_id = NULL, ${SET_STAMP}
      WHERE loan_id = ? AND kind = 'loan-payment' AND loan_interest_amount IS NULL`,
    params: [countedCategoryFor(loan), now, loan.id],
  };
}

/** The same for a changed interest Category, on every payment with interest. */
export function interestCategoryStatement(loan: Loan, now: UtcMillis): Statement {
  return {
    sql: `UPDATE entries SET category_id = ?, subcategory_id = NULL, ${SET_STAMP}
      WHERE loan_id = ? AND kind = 'loan-payment' AND loan_interest_amount IS NOT NULL`,
    params: [loan.interestCategoryId, now, loan.id],
  };
}

/** The Category statements of a Loan save: none, one or both. No payment is in both. */
export const categoryStatements = (before: Loan, loan: Loan, now: UtcMillis): Statement[] => [
  ...(countedCategoryChanged(before, loan) ? [countedCategoryStatement(loan, now)] : []),
  ...(interestCategoryChanged(before, loan) ? [interestCategoryStatement(loan, now)] : []),
];

/** The interest Category chosen now; null when none was, or it is not there any more. */
export const stillThere = async (client: ReadClient, chosen: CategoryId | null | undefined) =>
  chosen && (await holds(client, categoryExists(chosen))) ? chosen : null;

/**
 * Gives a Loan its first interest Category, in the write of the payment that chose it. A Loan that
 * has one by then keeps it, so sent again it changes nothing.
 */
export function interestCategoryOnce(
  loanId: LoanId,
  categoryId: CategoryId,
  now: UtcMillis,
): Statement {
  return {
    sql: `UPDATE loans SET interest_category_id = ?, ${SET_STAMP}
      WHERE id = ? AND interest_category_id IS NULL`,
    params: [categoryId, now, loanId],
  };
}

/** `needs`, and for the first interest of a Loan with no interest Category, what gives it the row's. */
export function withFirstCategory(
  loan: Loan,
  row: Pick<Entry, 'categoryId'> & Partial<Pick<Entry, 'loanInterestAmount'>>,
  needs: SqlFragment | null,
  now: UtcMillis,
) {
  const first = loan.interestCategoryId === null && row.loanInterestAmount ? row.categoryId : null;
  if (first === null) return { needs };
  return {
    needs: wherePart(needs, categoryExists(first)),
    after: [interestCategoryOnce(loan.id, first, now)],
  };
}
