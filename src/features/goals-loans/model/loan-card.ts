import type { Book, BookId, CurrencyCode, LoanDirection, LoanId, TotalAmount } from '@/domain';
import type { LoadState } from '@/shared/lib/load-status';

/** What a Loan card needs of a Loan with its amounts (the db's `LoanWithAmounts` fits). */
export interface LoanItem {
  readonly loan: {
    readonly id: LoanId;
    readonly name: string;
    readonly direction: LoanDirection;
    readonly currency: CurrencyCode;
    readonly bookId: BookId;
    readonly isPinned: boolean;
  };
  readonly remaining: TotalAmount;
  readonly settled: boolean;
}

/** The pinned Loans that are not settled, in the order given: the ones a Loans list shows. */
export function pinnedOpenLoans(loans: readonly LoanItem[]): LoanItem[] {
  return loans.filter((item) => item.loan.isPinned && !item.settled);
}

/** Which words sit by the amount: you pay on a Borrowed Loan, you collect on a Lent one. */
export type LoanStatus = 'pay' | 'collect' | 'settled';

export interface LoanCardModel {
  readonly id: LoanId;
  readonly name: string;
  readonly direction: LoanDirection;
  readonly bookId: BookId;
  readonly currency: CurrencyCode;
  readonly remaining: TotalAmount;
  readonly settled: boolean;
  readonly status: LoanStatus;
}

/** The card of one Loan. */
export function loanCard(item: LoanItem): LoanCardModel {
  const { loan, remaining, settled } = item;
  return {
    id: loan.id,
    name: loan.name,
    direction: loan.direction,
    bookId: loan.bookId,
    currency: loan.currency,
    remaining,
    settled,
    status: settled ? 'settled' : loan.direction === 'lent' ? 'collect' : 'pay',
  };
}

/** What the Plan Loans section's view needs: the load state and the pinned open Loans' cards. */
export interface LoansSectionPage extends LoadState {
  readonly cards: readonly LoanCardModel[] | null;
  /** The Loans that are stored wrong. */
  readonly faulty: ReadonlySet<LoanId>;
  /** The Books, for the Book pill (it shows only once a Business Book is active). */
  readonly books: readonly Book[];
  /** Loans exist, open (pinned or not) or archived: the empty text must not say "No loans yet". */
  readonly hasLoans: boolean;
}
