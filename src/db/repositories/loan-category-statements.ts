import type { CategoryId, LoanId, UtcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import { SET_STAMP } from './sql-fragment';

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
