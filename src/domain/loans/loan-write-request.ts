import type { AccountId } from '../accounts/account';
import type { CategoryId } from '../categories/category';
import type { CivilDate } from '../dates/civil-date';
import type { Entry } from '../entries/entry';
import type { LoanId } from './loan';

/**
 * What the Entry editor asks of a Loan when it saves (plan §3 rules 1 and 12). The editor writes
 * its own row; the request makes the Loan's waiting Installments follow it, in the same transaction.
 * `loan-pay`: a new Entry links to the Loan as a payment. `loan-follow`: a saved payment or
 * forgiveness row changed (`stored` null: restored from Recently Deleted). Interest and its
 * Category left out read as none.
 */
export type LoanWriteRequest =
  | {
      readonly type: 'loan-pay';
      readonly loanId: LoanId;
      readonly amount: number;
      readonly interest?: number;
      /** The interest Category chosen now. */
      readonly interestCategoryId?: CategoryId | null;
      readonly date: CivilDate;
      /** The device's today: a paid date after it is refused (02 §4.8.7), as in the pay dialog. */
      readonly today: CivilDate;
      readonly accountId: AccountId | null;
    }
  | {
      readonly type: 'loan-follow';
      readonly loanId: LoanId;
      readonly stored: (Pick<Entry, 'amount'> & Partial<Pick<Entry, 'loanInterestAmount'>>) | null;
      readonly next: Pick<Entry, 'kind' | 'amount'> & Partial<Pick<Entry, 'loanInterestAmount'>>;
      /** The interest Category chosen now; null: none. */
      readonly interestCategoryId?: CategoryId | null;
    };
