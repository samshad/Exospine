import type { Entry } from '../entries/entry';
import type { Direction } from '../entries/entry-facts';
import type { CurrencyCode } from '../money/currency-code';
import type { MinorUnits } from '../money/money';
import { addTotalAmounts, isTooLarge, TOO_LARGE, type TotalAmount } from '../money/total-amount';
import { isSettled } from './loan-amounts';
import type { Loan } from './loan';

/** The side a payment takes: Lent Loans receive inflows, Borrowed Loans pay outflows (02 §4.8.6). */
export function paymentDirection(loan: Pick<Loan, 'direction'>): Direction {
  return loan.direction === 'lent' ? 'inflow' : 'outflow';
}

/** What makes an amount the same money: its currency, and whether it comes in or goes out. */
export type MoneySide = Pick<Entry, 'currency' | 'direction'>;

export const sameMoneySide = (a: MoneySide, b: MoneySide): boolean =>
  a.currency === b.currency && a.direction === b.direction;

/** The currency and side every payment of the Loan has. */
export const paymentSide = (loan: Pick<Loan, 'currency' | 'direction'>): MoneySide => ({
  currency: loan.currency,
  direction: paymentDirection(loan),
});

/**
 * Whether the editor's Loan picker lists the Loan for an Entry (stories 95, 98; plan §3 rule 7):
 * same currency, matching payment side, not archived, not settled. Any Book fits.
 */
export function loanFitsEntry(
  loan: Pick<Loan, 'direction' | 'currency' | 'isArchived'>,
  remaining: TotalAmount,
  entry: { readonly currency: CurrencyCode; readonly direction: Direction },
): boolean {
  return (
    !loan.isArchived &&
    !isSettled(remaining) &&
    loan.currency === entry.currency &&
    paymentDirection(loan) === entry.direction
  );
}

/**
 * The most one payment can be: what is left, plus the saved payment's own amount when it is
 * being edited (`own`, zero for a new one). Too large when Remaining is.
 */
export function paymentCap(remaining: TotalAmount, own: MinorUnits | 0 = 0): TotalAmount {
  return isTooLarge(remaining) ? TOO_LARGE : addTotalAmounts(remaining, own);
}
