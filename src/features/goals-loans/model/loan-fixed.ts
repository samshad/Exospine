import {
  type Account,
  type Loan,
  loanAmountLocked,
  type LoanStartRow,
  startRowGone,
  startRowOnClosedAccount,
} from '@/domain';

import { type LoanForm, withLockedAmount, withLockedStart, withLockedStartDate } from './loan-form';

/** What a saved Loan's form can't change, besides `LoanLocks`. */
export interface LoanFixed {
  /** `startRowGone`: the amount and the Start date. */
  readonly startGone: boolean;
  /** The amount: `startGone`, or `loanAmountLocked`. */
  readonly amountLocked: boolean;
  /** `startRowOnClosedAccount`: side, start mode and currency. */
  readonly rowLocked: boolean;
}

export function loanFixed(
  loan: Loan | null, // as stored, not of `sumsOfFirstRow`; null for a new Loan: all false
  first: Pick<LoanStartRow, 'amount' | 'accountId'> | null,
  accounts: readonly Account[],
): LoanFixed {
  if (loan === null) return { startGone: false, amountLocked: false, rowLocked: false };
  const startGone = startRowGone(loan.principal, first);
  return {
    startGone,
    amountLocked: startGone || loanAmountLocked(loan, first, accounts),
    rowLocked: startRowOnClosedAccount(loan, first, accounts),
  };
}

/** The form with every fixed field as in `start`. */
export const withFixed = (form: LoanForm, fixed: LoanFixed, start: LoanForm): LoanForm =>
  withLockedStart(
    withLockedStartDate(
      withLockedAmount(form, fixed.amountLocked, start.amountText),
      fixed.startGone,
      start.startDate,
    ),
    fixed.rowLocked,
    start,
  );
