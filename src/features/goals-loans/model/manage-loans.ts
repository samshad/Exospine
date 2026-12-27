import type { Loan, LoanId } from '@/domain';

import { type LoanCardModel, loanCard, type LoanItem } from './loan-card';
import type { ManageListData } from './manage-rows';

/** A stored Loan with its amounts, keyed by `id` as the shared Manage list wants. */
export interface ManageLoanSource extends LoanItem {
  readonly id: LoanId;
  readonly loan: Loan;
}

export const manageLoanSource = (row: LoanItem & { readonly loan: Loan }): ManageLoanSource => ({
  ...row,
  id: row.loan.id,
});

/** One Manage row: the card of the Loan (name, status, badges) and the Loan its actions act on. */
export interface ManageLoanItem extends LoanCardModel {
  readonly loan: Loan;
}

export const manageLoanItem = (source: ManageLoanSource): ManageLoanItem => ({
  ...loanCard(source),
  loan: source.loan,
});

/** What the Manage loans container hands its view. */
export type ManageLoansPageData = ManageListData<LoanId, ManageLoanItem>;
