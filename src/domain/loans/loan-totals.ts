import { compareCivilDates, type CivilDate } from '../dates/civil-date';
import { compareCurrencyCodes, type CurrencyCode } from '../money/currency-code';
import { addTotalAmounts, type TotalAmount } from '../money/total-amount';
import { isSettled } from './loan-amounts';
import type { Loan } from './loan';

/** One Loan as the totals see it: archived and settled Loans are passed in too. */
export interface LoanTotalsInput {
  readonly direction: Loan['direction'];
  readonly currency: CurrencyCode;
  readonly remaining: TotalAmount;
  /** The soonest waiting Installment's due date; null for none (a Flexible Loan). */
  readonly nextDue: CivilDate | null;
}

/** The totals of one currency (02 §4.8.14). */
export interface LoanCurrencyTotals {
  readonly currency: CurrencyCode;
  /** Left to collect on Lent Loans ("You're owed"). */
  readonly lent: TotalAmount;
  /** Left to pay on Borrowed Loans ("You owe"). */
  readonly borrowed: TotalAmount;
  readonly lentUnsettled: number;
  readonly borrowedUnsettled: number;
  /** The soonest due date over the unsettled Loans of this currency; null when none. */
  readonly soonestDue: CivilDate | null;
}

/**
 * Lent and Borrowed per currency, ordered by currency code. Archived unsettled Loans still count
 * (story 56), so the caller passes every Loan it wants counted. A settled Loan adds nothing.
 */
export function loanTotals(loans: readonly LoanTotalsInput[]): LoanCurrencyTotals[] {
  const byCurrency = new Map<CurrencyCode, LoanCurrencyTotals>();
  for (const loan of loans) {
    const row = byCurrency.get(loan.currency) ?? {
      currency: loan.currency,
      lent: 0,
      borrowed: 0,
      lentUnsettled: 0,
      borrowedUnsettled: 0,
      soonestDue: null,
    };
    const unsettled = !isSettled(loan.remaining);
    const lent = loan.direction === 'lent';
    const due = unsettled ? loan.nextDue : null;
    byCurrency.set(loan.currency, {
      ...row,
      lent: lent ? addTotalAmounts(row.lent, loan.remaining) : row.lent,
      borrowed: lent ? row.borrowed : addTotalAmounts(row.borrowed, loan.remaining),
      lentUnsettled: row.lentUnsettled + (lent && unsettled ? 1 : 0),
      borrowedUnsettled: row.borrowedUnsettled + (!lent && unsettled ? 1 : 0),
      soonestDue:
        due !== null && (row.soonestDue === null || compareCivilDates(due, row.soonestDue) < 0)
          ? due
          : row.soonestDue,
    });
  }
  return [...byCurrency.values()].sort((a, b) => compareCurrencyCodes(a.currency, b.currency));
}
