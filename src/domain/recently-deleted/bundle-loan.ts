import type { RemovedRow } from './bundle';
import type { BinShape } from './bundle-budget';
import { describeRowWithEntries, rowWithEntriesRemoved } from './bundle-row-entries';
import type { ItemPayload } from './item';

/** The Loan variant of a delete target: the Loan, its first Principal row and waiting Installments. */
export type LoanDeleteTarget = Extract<ItemPayload, { type: 'loan' }>;

/** The rows a Loan delete removes: the Loan, then one Entry marker each. */
export const loanRemovedRows = (target: LoanDeleteTarget): RemovedRow[] =>
  rowWithEntriesRemoved('loans', target.loan.id, target.entries);

/** The Recently Deleted item of a deleted Loan; it names what the Loan and its rows use. */
export function describeLoan(target: LoanDeleteTarget): BinShape {
  const { loan, entries } = target;
  return describeRowWithEntries(
    {
      amountMinor: loan.principal,
      currency: loan.currency,
      itemType: 'loan',
      itemId: loan.id,
      payload: target,
      title: loan.name,
    },
    entries,
    {
      accountId: loan.accountId,
      categoryIds: [loan.countedCategoryId, loan.interestCategoryId],
      bookId: loan.bookId,
    },
  );
}
