import type { Account, AccountId } from '../accounts/account';
import type { CategoryId } from '../categories/category';
import type { Entry } from '../entries/entry';
import { accountProblems, type EntryAccountProblem } from '../entries/entry-validation';
import type { CurrencyCode } from '../money/currency-code';
import type { Loan } from './loan';

/**
 * The Category every payment on this Loan carries (ADR 0036): the counted one on a No-account Loan,
 * whichever Account pays; none on a Loan that went into an Account, even a cash repayment.
 */
export function countedCategoryFor(
  loan: Pick<Loan, 'startMode' | 'countedCategoryId'>,
): CategoryId | null {
  return loan.startMode === 'none' ? loan.countedCategoryId : null;
}

/**
 * The Category of a payment row, posted or waiting: with interest the Loan's interest Category,
 * else the one `chosen` with the payment; without, the counted one.
 */
export function paymentCategoryFor(
  loan: Pick<Loan, 'startMode' | 'countedCategoryId' | 'interestCategoryId'>,
  interest: number | null,
  chosen: CategoryId | null = null,
): CategoryId | null {
  return interest === null ? countedCategoryFor(loan) : (loan.interestCategoryId ?? chosen);
}

/**
 * The Category and Subcategory of a stored payment row whose money changes to `interest`. With no
 * interest before and none after it keeps both. Else it takes `paymentCategoryFor`, and keeps its
 * Subcategory only under the same Category.
 */
export function changedPaymentCategory(
  loan: Pick<Loan, 'startMode' | 'countedCategoryId' | 'interestCategoryId'>,
  row: Pick<Entry, 'categoryId' | 'subcategoryId' | 'loanInterestAmount'>,
  interest: number | null,
  chosen: CategoryId | null = null,
): Pick<Entry, 'categoryId' | 'subcategoryId'> {
  const { categoryId: stored, subcategoryId } = row;
  if (!row.loanInterestAmount && !interest) return { categoryId: stored, subcategoryId };
  const categoryId = paymentCategoryFor(loan, interest === 0 ? null : interest, chosen);
  return { categoryId, subcategoryId: categoryId === stored ? subcategoryId : null };
}

/**
 * The Account checks of 02 §4.4 for a Loan's Account: present, known, in the Loan's currency, open
 * unless it is the one already stored (`storedAccountId`).
 */
export function loanAccountProblems(input: {
  readonly currency: CurrencyCode;
  readonly accountId: AccountId | null;
  readonly accounts: readonly Account[];
  readonly storedAccountId?: AccountId | null | undefined;
}): EntryAccountProblem[] {
  const { currency, accountId, accounts, storedAccountId = null } = input;
  const stored = storedAccountId === null ? null : { accountId: storedAccountId };
  return accountProblems({ accountId, currency }, { accounts, stored });
}

/**
 * Whether a pay or lend-more dialog's chosen Account is refused (unknown, closed, or not in the
 * Loan's currency). No Account (cash) is allowed; `accounts` absent means it is not checked.
 */
export function paymentAccountRefused(
  loan: Pick<Loan, 'currency'>,
  accountId: AccountId | null,
  accounts: readonly Account[] | undefined,
): boolean {
  if (accountId === null || accounts === undefined) return false;
  return loanAccountProblems({ currency: loan.currency, accountId, accounts }).length > 0;
}
