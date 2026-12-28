import type { CategoryId, Entry, Loan, LoanId, UtcMillis } from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { categoryExists, holds } from './loan-guards';
import { SET_STAMP, type SqlFragment, wherePart } from './sql-fragment';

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
