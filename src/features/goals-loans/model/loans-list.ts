import type { Book, CurrencyCode, LoanCurrencyTotals, LoanId, TotalAmount } from '@/domain';
import type { LoadState } from '@/shared/lib/load-status';

import type { LoanCardModel } from './loan-card';

export type LoanFilter = 'all' | 'lent' | 'borrowed';

/** The `?filter=` value: only "lent" and "borrowed" are read; anything else means All. */
export function parseLoanFilter(param: string | null): LoanFilter {
  return param === 'lent' || param === 'borrowed' ? param : 'all';
}

export interface LoanTotalsLine {
  readonly currency: CurrencyCode;
  /** Left to pay on Borrowed Loans. */
  readonly owe: TotalAmount;
  /** Left to collect on Lent Loans. */
  readonly owed: TotalAmount;
}

/** One line per currency that still has an unsettled Loan; a settled-only currency adds none. */
export function totalsLines(totals: readonly LoanCurrencyTotals[]): LoanTotalsLine[] {
  return totals
    .filter((row) => row.lentUnsettled + row.borrowedUnsettled > 0)
    .map((row) => ({ currency: row.currency, owe: row.borrowed, owed: row.lent }));
}

/** What the Loans exist: none at all, only archived ones, or some open; null until both reads load. */
export type LoansPresence = 'none' | 'only-archived' | 'some' | null;

/** The one rule the list page and the Plan section share for "are there Loans, and which kind". */
export function loansPresence(
  open: readonly unknown[] | undefined,
  archived: readonly unknown[] | undefined,
): LoansPresence {
  if (open === undefined || archived === undefined) return null;
  if (open.length > 0) return 'some';
  return archived.length > 0 ? 'only-archived' : 'none';
}

/** The cards of the chosen side whose name holds the search, in the given order. */
export function shownCards(
  cards: readonly LoanCardModel[],
  filter: LoanFilter,
  matches: (name: string) => boolean,
): LoanCardModel[] {
  return cards.filter(
    (card) => (filter === 'all' || card.direction === filter) && matches(card.name),
  );
}

/** What the Loans list page's view needs. */
export interface LoansListData extends LoadState {
  readonly filter: LoanFilter;
  readonly onFilter: (filter: LoanFilter) => void;
  readonly search: string;
  readonly onSearch: (search: string) => void;
  /** Null until Loans load. */
  readonly shown: readonly LoanCardModel[] | null;
  /** The Loans that are stored wrong. */
  readonly faulty: ReadonlySet<LoanId>;
  /** The totals card lines; null until they load. */
  readonly totals: readonly LoanTotalsLine[] | null;
  /** None at all, only archived (the list points to Manage) or some open; null while loading. */
  readonly presence: LoansPresence;
  /** The Books, for the Book pill. */
  readonly books: readonly Book[];
}
