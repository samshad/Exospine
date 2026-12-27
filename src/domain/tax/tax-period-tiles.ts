import { HOME_BOOK_ID, type Book } from '../books/book';
import { compareCivilDates, isWithin, type CivilDate } from '../dates/civil-date';
import { periodOf, quarterOf, type Period } from '../dates/period';
import type { CurrencyCode } from '../money/currency-code';
import type { TotalAmount } from '../money/total-amount';
import { accountYearRange, firstOfMonth } from '../reports/account-year';
import { reportTotals } from '../reports/report-totals';
import type { TaxFiling } from './tax-filing';
import { returnGroups, type TaxTotalsGroup } from './tax-period-totals';
import { taxBookIds, type TaxBookPick } from './tax-return';

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

/** The Tax Periods a year offers as tiles. */
export function taxPeriodTiles(year: number): {
  quarters: readonly Period[];
  months: readonly Period[];
  year: Period;
} {
  return {
    quarters: [1, 4, 7, 10].map((month) => quarterOf(firstOfMonth(year, month))),
    months: MONTHS.map((month) => periodOf('month', firstOfMonth(year, month))),
    year: periodOf('year', firstOfMonth(year, 1)),
  };
}

/** What a quarter's tile says: nothing, one net, or how many currencies it holds. */
export type QuarterNet =
  | { readonly kind: 'none' }
  | { readonly kind: 'net'; readonly currency: CurrencyCode; readonly net: TotalAmount }
  | { readonly kind: 'currencies'; readonly count: number };

/**
 * A period's net tax from groups that hold it. Business groups only, so a currency only Home holds
 * never turns a net into "2 currencies"; Home picked has no net.
 */
export function quarterNet(
  groups: readonly TaxTotalsGroup[],
  period: Period,
  pick: TaxBookPick,
  books: readonly Book[],
): QuarterNet {
  const { from, to } = period;
  if (from === null) return { kind: 'none' };
  const ids = taxBookIds(pick, books);
  const totals = reportTotals(
    returnGroups(groups).filter(
      (g) => g.bookId !== HOME_BOOK_ID && ids.includes(g.bookId) && isWithin(g.month, from, to),
    ),
  );
  const [first, ...rest] = totals;
  if (first === undefined) return { kind: 'none' };
  return rest.length === 0
    ? { kind: 'net', currency: first.currency, net: first.netTax }
    : { kind: 'currencies', count: totals.length };
}

/**
 * The years the report offers: from the earlier of the first Posted Entry and the earliest filing
 * (else this year) to this year.
 */
export function taxYearRange(
  firstPosted: CivilDate | null,
  filings: readonly TaxFiling[],
  today: CivilDate,
): { from: number; to: number } {
  const starts = filings.map((filing) => filing.periodStart);
  if (firstPosted !== null) starts.push(firstPosted);
  return accountYearRange(starts.sort(compareCivilDates)[0] ?? null, today);
}
