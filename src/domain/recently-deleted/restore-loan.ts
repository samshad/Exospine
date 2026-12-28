import type { Account } from '../accounts/account';
import type { Category } from '../categories/category';
import type { CivilDate } from '../dates/civil-date';
import type { UtcMillis } from '../dates/instant';
import type { Entry } from '../entries/entry';
import { type EntryProblem, validateStandardEntry } from '../entries/entry-validation';
import { isWaitingInstallment, type WaitingInstallment } from '../loans/installment-changes';
import type { Loan } from '../loans/loan';
import { principalDirection } from '../loans/loan-actions';
import { checkLoanRowEdit, type LoanRowRefusal } from '../loans/loan-edit-rules';
import { loanForgiven, loanPaid, loanRemaining, loanStarted } from '../loans/loan-amounts';
import { paymentDirection } from '../loans/loan-fit';
import type { CurrencyCode } from '../money/currency-code';
import type { MinorUnits } from '../money/money';
import { addTotalAmounts, isTooLarge, type TotalAmount } from '../money/total-amount';
import type { ItemPayload, RecentlyDeletedItem } from './item';

/**
 * Why a Loan row can not come back from Recently Deleted: a Loan rule (plan §10 item 11), the Loan
 * is gone for good, restored without its Loan the row would not be a valid Standard Entry, it has
 * interest and the Loan no longer goes through an Account (`interest-no-account`), or it is
 * an Installment of another payment plan than the one that waits (`otherPlanRows`), live
 * (`other-plan`) or coming back with its Loan in the same Restore (`other-plan-both`). Or, back,
 * it would leave the Loan with a tax that does not count (`tax-not-counted`).
 */
export type LoanRestoreReason =
  | LoanRowRefusal['reason']
  | 'gone'
  | 'needs-loan'
  | 'interest-no-account'
  | 'other-plan'
  | 'other-plan-both'
  | 'tax-not-counted';

/** The Loan's currency or side changed since the row was deleted, with what the sentence names. */
export type LoanMismatch =
  | {
      readonly kind: 'other-currency';
      readonly loanCurrency: CurrencyCode;
      readonly entryCurrency: CurrencyCode;
    }
  | { readonly kind: 'other-side'; readonly loanDirection: Loan['direction'] }
  | {
      readonly kind: 'other-currency-and-side';
      readonly loanCurrency: CurrencyCode;
      readonly entryCurrency: CurrencyCode;
      readonly loanDirection: Loan['direction'];
    };

/** Everything that stops a Loan row from coming back. */
export type LoanRestoreStop = LoanRestoreReason | LoanMismatch;

/** Why an Undo cannot put a Loan row back: a restore's reason, or the Loan is in Recently Deleted too. */
export type LoanUndoReason = LoanRestoreStop | 'loan-in-recently-deleted';

/** What a Loan row's restore is checked against: the live Loan, with the numbers `checkLoanRowEdit` reads. */
export interface LoanRestoreFacts {
  readonly loan: Pick<
    Loan,
    'id' | 'isArchived' | 'currency' | 'direction' | 'principal' | 'startMode'
  >;
  /** Remaining before the restore. */
  readonly remaining: TotalAmount;
  /** What Remaining comes from: it stops at zero, also when more was paid than is lent now. */
  readonly started: TotalAmount;
  readonly paid: TotalAmount;
  readonly forgiven: TotalAmount;
  /** The first Principal row; null when the Loan has none. */
  readonly start: {
    readonly rowId: string;
    readonly date: CivilDate;
    readonly amount: MinorUnits;
    readonly createdAt: UtcMillis;
    readonly hasTax: boolean;
  } | null;
  /** The Installments that wait now; the same `createdAt` is the same payment plan. */
  readonly waiting: readonly (Pick<WaitingInstallment, 'amount' | 'interest'> &
    Pick<Entry, 'createdAt' | 'updatedAt'>)[];
}

type LoanStart = NonNullable<LoanRestoreFacts['start']>;

/** A Principal row as the start of its Loan. */
export function startOf(entry: Entry): LoanStart {
  const { id: rowId, occurredOn: date, amount, createdAt } = entry;
  const hasTax = entry.taxRate !== null || entry.taxAmount !== null;
  return { rowId, date, amount, createdAt, hasTax };
}

/** The first of two Principal rows is the start: by date, then when it was made, then id. */
export const compareStarts = (a: LoanStart, b: LoanStart): number =>
  a.date.localeCompare(b.date) ||
  a.createdAt - b.createdAt ||
  (a.rowId < b.rowId ? -1 : a.rowId > b.rowId ? 1 : 0);

/** The facts of a Loan that is in Recently Deleted with its rows, for the check that runs once it is restored too. */
export function binnedLoanFacts(payload: Extract<ItemPayload, { type: 'loan' }>): LoanRestoreFacts {
  const [first] = payload.entries
    .filter((entry) => entry.kind === 'loan-principal' && entry.status === 'posted')
    .map(startOf)
    .sort(compareStarts);
  const { loan, entries } = payload;
  const started = loanStarted(loan, entries);
  const paid = loanPaid(loan, entries);
  const forgiven = loanForgiven(loan, entries);
  return {
    loan,
    remaining: loanRemaining(started, paid, forgiven),
    started,
    paid,
    forgiven,
    start: first ?? null,
    waiting: entries.filter(isWaitingInstallment).map((row) => ({
      amount: row.amount,
      interest: row.loanInterestAmount,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    })),
  };
}

/**
 * With no lend row left the Loan's own Principal counts as lent, and the first lend row that comes
 * back replaces it: true when the lend rows that come back lend less than is paid and forgiven, and
 * less than counts as lent now. Rows that lend as much as that make the Loan no worse.
 */
function lendsLessThanPaid(entry: Entry, facts: LoanRestoreFacts, lent: TotalAmount): boolean {
  if (entry.kind !== 'loan-principal' || entry.status !== 'posted') return false;
  const { start, started } = facts;
  const used = addTotalAmounts(facts.paid, facts.forgiven);
  if (start !== null || isTooLarge(lent) || isTooLarge(used)) return false;
  return lent < used && (isTooLarge(started) || lent < started);
}

/** How a Loan row differs from its Loan, or null: another currency, the side its kind does not take, or both. */
export function loanMismatch(
  entry: Entry,
  loan: Pick<Loan, 'currency' | 'direction'>,
): LoanMismatch | null {
  const side = entry.kind === 'loan-payment' ? paymentDirection(loan) : principalDirection(loan);
  const sameSide = entry.direction === side;
  const loanDirection = loan.direction;
  if (entry.currency === loan.currency) {
    return sameSide ? null : { kind: 'other-side', loanDirection };
  }
  const currencies = { loanCurrency: loan.currency, entryCurrency: entry.currency };
  return sameSide
    ? { kind: 'other-currency', ...currencies }
    : { kind: 'other-currency-and-side', ...currencies, loanDirection };
}

/**
 * Whether `entry` is the start row that was deleted while a later "Borrow more" became the start: a
 * Principal row made no later than the start of today, which carries no tax, and still of the Loan's
 * own Principal. It may come back though it is dated before that start. A start of today with that
 * same amount refuses it: a save of the Loan may have put the Principal there, and it would count twice.
 */
function isOwnStartRow(entry: Entry, facts: LoanRestoreFacts): boolean {
  const { start, loan } = facts;
  return (
    entry.kind === 'loan-principal' &&
    start !== null &&
    entry.createdAt <= start.createdAt &&
    !start.hasTax &&
    entry.amount === loan.principal &&
    start.amount !== loan.principal
  );
}

/**
 * A Loan's tax counts only on its start. True when, with `entry` back, the Principal row that is
 * not the start carries a tax: the start now, if `entry` comes before it, else `entry` itself.
 */
export function stopsLoanTax(entry: Entry, facts: LoanRestoreFacts): boolean {
  const { start } = facts;
  if (entry.kind !== 'loan-principal' || entry.status !== 'posted' || start === null) return false;
  const back = startOf(entry);
  return compareStarts(back, start) < 0 ? start.hasTax : back.hasTax;
}

/**
 * What stops a Loan row (a payment, forgiveness, lend or borrow more row, or a waiting
 * Installment) from coming back, or null: the Loan is gone for good, now in another currency or on
 * the other side, archived or settled, or the amount would push Paid above Started (02 §4.8.7,
 * §4.8.11). `lent` is what all lend or borrow more rows of the Loan that come back in the same
 * write lend, `entry` among them. Last, a row that would leave a tax uncounted (`stopsLoanTax`).
 */
export function loanRestoreRefusal(
  entry: Entry,
  facts: LoanRestoreFacts | undefined,
  lent: TotalAmount = entry.amount,
): LoanRestoreStop | null {
  if (facts === undefined) return 'gone';
  const stop = loanRuleRefusal(entry, facts, lent);
  if (stop !== null) return stop;
  return stopsLoanTax(entry, facts) ? 'tax-not-counted' : null;
}

/** `loanRestoreRefusal` without the tax check, which a group of rows asks on its own. */
export function loanRuleRefusal(
  entry: Entry,
  facts: LoanRestoreFacts,
  lent: TotalAmount,
): LoanRestoreStop | null {
  const mismatch = loanMismatch(entry, facts.loan);
  if (mismatch !== null) return mismatch;
  if (entry.loanInterestAmount !== null && facts.loan.startMode === 'none') {
    return 'interest-no-account';
  }
  const refusal = checkLoanRowEdit(null, entry, {
    startRowId: facts.start?.rowId ?? null,
    startDate:
      facts.start === null || isOwnStartRow(entry, facts) ? entry.occurredOn : facts.start.date,
    remaining: facts.remaining,
    isArchived: facts.loan.isArchived,
  });
  if (refusal !== null) return refusal.reason;
  return lendsLessThanPaid(entry, facts, lent) ? 'below-limit' : null;
}

/** The Loan item in Recently Deleted that `entry` names, or undefined. */
export const binnedLoanOf = (
  bin: readonly RecentlyDeletedItem[],
  entry: Entry,
): RecentlyDeletedItem | undefined =>
  bin.find((item) => item.itemType === 'loan' && item.itemId === entry.loanId);

/** Problems the restore check reports itself, with its own dialog (a parent in the bin or gone). */
const PARENT_PROBLEMS: readonly EntryProblem[] = [
  'account-missing',
  'category-missing',
  'subcategory-missing',
];

/**
 * A Loan row restored without its Loan: an ordinary Standard Entry with the link cleared, or null
 * when that Entry would not be valid (02 §4.4), e.g. a row with no Account or no Category.
 */
export function loanRowWithoutLoan(
  entry: Entry,
  ctx: { readonly accounts: readonly Account[]; readonly categories: readonly Category[] },
): Entry | null {
  const standard: Entry = { ...entry, loanId: null, kind: 'standard', loanInterestAmount: null };
  // `stored` is the row itself: a closed Account or archived Category it already uses stays fine.
  const checked = validateStandardEntry(standard, { ...ctx, books: [], stored: standard }); // its own Book is never refused
  if (checked.ok) return standard;
  return checked.error.every((problem) => PARENT_PROBLEMS.includes(problem)) ? standard : null;
}
