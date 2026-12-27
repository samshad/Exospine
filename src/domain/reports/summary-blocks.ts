import { compareCivilDates, type CivilDate } from '../dates/civil-date';
import type { Period } from '../dates/period';
import type { CurrencyTotals } from '../entries/filter-totals';
import type { LoanCurrencyTotals } from '../loans/loan-totals';
import { compareCurrencyCodes, type CurrencyCode } from '../money/currency-code';
import type { TotalAmount } from '../money/total-amount';

/** One currency's Summary figures; currencies are never added together. */
export interface SummaryBlock {
  readonly currency: CurrencyCode;
  readonly income: TotalAmount;
  readonly expense: TotalAmount;
  readonly net: TotalAmount;
  /** Null when the Loan rows are hidden. */
  readonly lent: TotalAmount | null;
  readonly borrowed: TotalAmount | null;
  readonly overdueIn: TotalAmount;
  readonly overdueOut: TotalAmount;
  readonly dueLaterIn: TotalAmount;
  readonly dueLaterOut: TotalAmount;
  /** Tax payments and refunds, in none of the figures above; absent with no such row. */
  readonly taxPayments?: TotalAmount;
  readonly taxRefunds?: TotalAmount;
  /** Set when the block is here for its tax rows only. */
  readonly taxAlone?: true;
}

const find = <T extends { readonly currency: CurrencyCode }>(
  rows: readonly T[],
  currency: CurrencyCode,
): T | undefined => rows.find((row) => row.currency === currency);

/**
 * One block per currency found in any input, A to Z; a missing figure is 0. Waiting money is
 * the Income (in) and Expense (out) of its rows and never enters Income, Expense or Net.
 * `loans` null (Loan rows hidden) gives null Lent and Borrowed. A Loan currency adds a block only
 * while some Loan in it is still owed as of the period end (the as-of totals passed in).
 */
export function summaryBlocks(
  realized: readonly CurrencyTotals[],
  overdue: readonly CurrencyTotals[],
  dueLater: readonly CurrencyTotals[],
  loans: readonly LoanCurrencyTotals[] | null,
): SummaryBlock[] {
  const owedLoans = (loans ?? []).filter((row) => row.lentUnsettled + row.borrowedUnsettled > 0);
  const codes = new Set<CurrencyCode>(
    [...realized, ...overdue, ...dueLater, ...owedLoans].map((row) => row.currency),
  );
  return [...codes].sort(compareCurrencyCodes).map((currency) => {
    const main = find(realized, currency);
    const late = find(overdue, currency);
    const later = find(dueLater, currency);
    const loan = loans === null ? undefined : find(loans, currency);
    const taxAlone =
      main?.taxOnly === true &&
      late === undefined &&
      later === undefined &&
      find(owedLoans, currency) === undefined;
    return {
      currency,
      ...(main?.taxPayments === undefined ? {} : { taxPayments: main.taxPayments }),
      ...(main?.taxRefunds === undefined ? {} : { taxRefunds: main.taxRefunds }),
      ...(taxAlone ? { taxAlone } : {}),
      income: main?.income ?? 0,
      expense: main?.expense ?? 0,
      net: main?.net ?? 0,
      lent: loans === null ? null : (loan?.lent ?? 0),
      borrowed: loans === null ? null : (loan?.borrowed ?? 0),
      overdueIn: late?.income ?? 0,
      overdueOut: late?.expense ?? 0,
      dueLaterIn: later?.income ?? 0,
      dueLaterOut: later?.expense ?? 0,
    };
  });
}

/** True when there is nothing to summarise. */
export const isSummaryEmpty = (blocks: readonly SummaryBlock[]): boolean => blocks.length === 0;

/** The day Lent and Borrowed are read as of: the period's last day, or today when it runs past today. */
export function loanAsOf(period: Period, today: CivilDate): CivilDate {
  return period.to !== null && compareCivilDates(period.to, today) < 0 ? period.to : today;
}
