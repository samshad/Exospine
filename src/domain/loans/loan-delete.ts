import type { Entry } from '../entries/entry';
import { isWaitingInstallment } from './installment-changes';
import type { Loan } from './loan';

/** The Entry facts the delete check needs. */
export type LoanDeleteEntry = Pick<Entry, 'loanId' | 'kind' | 'status'>;

/**
 * Whether a Loan may be deleted (stories 93, 94; plan §10 item 13). Unused means: the one first
 * Principal row and waiting Installments only. Any payment, forgiveness or borrow or lend more
 * row, or any Recently Deleted item counted as its use (`binItems`: not its own binned Entries),
 * makes it used.
 */
export function canDeleteLoan(
  loan: Pick<Loan, 'id'>,
  entries: readonly LoanDeleteEntry[],
  binItems: number,
): boolean {
  if (binItems > 0) return false;
  let principals = 0;
  for (const entry of entries) {
    if (entry.loanId !== loan.id) continue;
    if (entry.kind === 'loan-principal') principals += 1;
    else if (!isWaitingInstallment(entry)) return false;
  }
  return principals <= 1;
}
