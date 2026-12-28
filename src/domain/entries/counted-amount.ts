import type { MinorUnits } from '../money/money';
import type { Entry } from './entry';

/**
 * The amount an Entry adds to its Side of a total or report: the interest of a Loan Payment that
 * has some, else its full amount. It does not decide the Side. Balances count the full amount.
 */
export function countedAmount(row: Pick<Entry, 'amount' | 'loanInterestAmount'>): MinorUnits {
  return row.loanInterestAmount ?? row.amount;
}
