import type { Account, AccountId } from '../accounts/account';
import { isOnClosedAccount } from '../accounts/account-guards';
import type { CivilDate } from '../dates/civil-date';
import type { MinorUnits } from '../money/money';
import type { StartTax } from '../tax/financed-start';
import type { Loan } from './loan';

/** The first Principal row's amount and date: a Loan edit writes them with the Loan. */
export interface LoanStartRow {
  readonly id?: string;
  readonly amount: MinorUnits;
  readonly occurredOn: CivilDate;
  /** Its stored tax; left out reads as none. */
  readonly tax?: StartTax;
  /** Where the row is stored, not always the Loan's Account; left out, it is the Loan's. */
  readonly accountId?: AccountId | null;
  /** Made at the same time as its Loan, so it is the start row; left out reads as false. */
  readonly madeWithLoan?: boolean;
}

/**
 * The start row was deleted: the Principal row that is first now is a later one, for its amount is
 * not the Loan's own and it was not made with the Loan. The amount alone is not enough: a start row
 * can be deleted, the Loan's amount changed and the row restored. A Loan put back from Recently
 * Deleted has a new `created_at`, so there only the amounts tell. `principal` is the one stored on
 * the Loan, never that of `sumsOfFirstRow`.
 */
export const startRowGone = (
  principal: MinorUnits,
  startRow: Pick<LoanStartRow, 'amount' | 'madeWithLoan'> | null,
): boolean => startRow !== null && startRow.amount !== principal && startRow.madeWithLoan !== true;

/** The Account the first Entry stands on; `accountId` left out, it is the stored Loan's. */
const startRowAt = (
  stored: Pick<Loan, 'accountId'>,
  startRow: Pick<LoanStartRow, 'accountId'>,
): AccountId | null => (startRow.accountId === undefined ? stored.accountId : startRow.accountId);

/** The first Entry stands on a Closed Account, which is read-only (ADR 0015). */
export const startRowOnClosedAccount = (
  stored: Pick<Loan, 'accountId'>,
  startRow: Pick<LoanStartRow, 'accountId'> | null,
  accounts: readonly Account[],
): boolean =>
  startRow !== null && isOnClosedAccount({ accountId: startRowAt(stored, startRow) }, accounts);

/**
 * The amount of a saved Loan is fixed while its first Entry stands on a Closed Account, whatever
 * its start mode, and that of an Account Loan while its own Account is closed. Ask it about the
 * Loan as STORED, so that moving the Loan off the Account in the same save does not get past it.
 */
export const loanAmountLocked = (
  loan: Pick<Loan, 'startMode' | 'accountId'>,
  startRow: Pick<LoanStartRow, 'accountId'> | null,
  accounts: readonly Account[],
): boolean =>
  startRowOnClosedAccount(loan, startRow, accounts) ||
  (loan.startMode === 'account' && isOnClosedAccount(loan, accounts));

/**
 * The amount the start row has after a save: the new Principal when it changed, else its own,
 * which can differ from the Loan's. The row's tax is taken from this amount.
 */
export const startRowAmount = (
  wished: MinorUnits,
  stored: MinorUnits,
  rowAmount: MinorUnits,
): MinorUnits => (wished !== stored ? wished : rowAmount);

/**
 * The Account the start row has after a save: it follows the Loan's new one, unless it stands on a
 * Closed Account, where it stays.
 */
export const startRowAccount = (
  wished: Pick<Loan, 'accountId'>,
  stored: Pick<Loan, 'accountId'>,
  startRow: Pick<LoanStartRow, 'accountId'>,
  accounts: readonly Account[],
): AccountId | null => {
  const stays =
    startRowOnClosedAccount(stored, startRow, accounts) || wished.accountId === stored.accountId;
  return stays ? startRowAt(stored, startRow) : wished.accountId;
};
