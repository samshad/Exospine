import type { Account, AccountId } from '../accounts/account';
import { isBookRefused, type Book, type BookId } from '../books/book';
import type { CategoryId } from '../categories/category';
import { compareCivilDates, type CivilDate } from '../dates/civil-date';
import type { RepeatUnit } from '../entries/entry';
import type { EntryAccountProblem } from '../entries/entry-validation';
import { hasIdShape } from '../id-shape';
import type { CurrencyCode } from '../money/currency-code';
import type { MinorUnits } from '../money/money';
import { type RunningSum, TOO_LARGE, type TotalAmount } from '../money/total-amount';
import { namedAmountProblems, type NamedAmountProblem } from '../named-amount';
import { err, ok, type Result } from '../result';
import { SERIES_PERIOD_CAP } from '../schedule/recurrence';
import { countChosen, editInstallmentCount } from './installment-count';
import { installmentShares } from './installment-split';
import { loanAccountProblems } from './loan-account';
import { loanInterestProblems } from './loan-interest-problems';
import type { PLAN_FIELDS } from './installment-count';

export type LoanId = string & { readonly __brand: 'LoanId' };

/** Letters, digits, `-` and `_`, 1 to 64 characters; the only way to make a LoanId from text. */
export function parseLoanId(text: string): Result<LoanId, 'invalid-id'> {
  return hasIdShape(text) ? ok(text as LoanId) : err('invalid-id');
}

/** Lent: you are owed and payments come in. Borrowed: you owe and payments go out (02 §4.8.6). */
export type LoanDirection = 'lent' | 'borrowed';
/** `account`: the money went into an account. `none`: not from any account (02 §4.8.3). */
export type LoanStartMode = 'account' | 'none';
export type LoanPlanKind = 'installments' | 'flexible';

/** Every field of 02 §2.9, plus the optional target date of a Flexible Loan (plan §10 item 8). */
export interface Loan {
  readonly id: LoanId;
  readonly name: string;
  readonly direction: LoanDirection;
  readonly principal: MinorUnits;
  readonly currency: CurrencyCode;
  readonly bookId: BookId;
  readonly startMode: LoanStartMode;
  readonly accountId: AccountId | null;
  readonly planKind: LoanPlanKind;
  readonly installmentCount: number | null;
  readonly intervalCount: number | null;
  readonly intervalUnit: RepeatUnit | null;
  readonly firstDueDate: CivilDate | null;
  readonly monthlyPayment: MinorUnits | null;
  readonly monthlyPaymentIsManual: boolean;
  readonly countedCategoryId: CategoryId | null;
  /** The Category the interest of a Loan Payment is filed under. */
  readonly interestCategoryId: CategoryId | null;
  /** What the user pays each time, interest included. */
  readonly installmentPaymentAmount: MinorUnits | null;
  readonly source: string | null;
  readonly product: string | null;
  readonly note: string | null;
  readonly targetDate: CivilDate | null;
  readonly colour: number | null;
  readonly icon: string | null;
  readonly emoji: string | null;
  readonly archivedInstallmentCount: number | null;
  readonly isPinned: boolean;
  readonly isArchived: boolean;
  readonly sortOrder: number;
}

/**
 * A form problem, one per error text of 03 §2.5.15 (story 73). `amount-below-settled`: the amount
 * is under `loanFloor`, what was paid or forgiven less what was lent or borrowed later.
 * `term-invalid`: a custom term is not 1 or more
 * months. `installment-count-required`: Installments need a whole number of payments, few enough
 * that each share of what is left is at least one Minor Unit. `category-required`: a No-account
 * Loan needs its counted Category. `category-not-allowed`: an account Loan has none. The account
 * problems are those of an Entry's Account. `book-missing`: the Book is unknown, or archived and
 * not the one the saved Loan is in. `count-below-done`: the new count is not above the payments
 * already made. `first-due-locked`: the first due date changed after a payment (the form disables
 * it; no text). `first-due-before-start`: an Installments plan that is still open to change would
 * fall due before the Loan starts. `interest-category-required`: an amount paid each time needs
 * the interest Category. `interest-category-in-use`: it is cleared while a payment that stays has
 * interest. `payment-below-share`: the amount paid each time is under `largestShare`.
 * `interest-not-allowed`: either field where no interest belongs (no text).
 */
export type LoanProblem =
  | NamedAmountProblem
  | EntryAccountProblem
  | 'category-required'
  | 'category-not-allowed'
  | 'book-missing'
  | 'amount-below-settled'
  | 'term-invalid'
  | 'installment-count-required'
  | 'count-below-done'
  | 'first-due-locked'
  | 'first-due-before-start'
  | 'start-after-more'
  | 'target-before-start'
  | 'interest-category-required'
  | 'interest-category-in-use'
  | 'payment-below-share'
  | 'interest-not-allowed';

/** What the Loan as saved says about its plan, for the checks of an edit. */
export interface StoredPlan {
  readonly planKind: LoanPlanKind;
  readonly installmentCount: number | null;
  readonly firstDueDate: CivilDate | null;
  readonly principal: MinorUnits;
  /** The first Principal row's date; null when there is none, so the Start date did not change. */
  readonly startDate: CivilDate | null;
  /**
   * The date of the first Principal row after the start row, in the order of
   * `FIRST_PRINCIPAL_OF_LOAN`; null or left out when there is none.
   */
  readonly moreOn?: CivilDate | null;
  /** The Posted Loan Payment rows on the Loan, Installment-backed or plain (not Principal or Forgiveness rows). */
  readonly paymentsMade: number;
  /** The waiting Installments a save finds. */
  readonly waiting: number;
  /** How many Installments a restore of an archived Loan makes (0 for none); null for an open one. */
  readonly restores: number | null;
  /** See `LoanSums`; left out reads as none. */
  readonly interestPaid?: TotalAmount | undefined;
  readonly hasInterest?: boolean | undefined;
  /** The saved plan fields; left out, none changed. */
  readonly plan?: Pick<Loan, (typeof PLAN_FIELDS)[number]> | undefined;
}

/** The text of `count-below-done`: "Enter more than the 3 payments already made." */
export function countBelowDoneText(done: number): string {
  return `Enter more than the ${String(done)} ${done === 1 ? 'payment' : 'payments'} already made.`;
}

/**
 * A new Start date stays on or before the next Principal row: after it, that row would be the start
 * (ADR 0056). The same day is fine, and a date left as saved is not judged.
 */
function startProblems(startDate: CivilDate, stored: StoredPlan | undefined): LoanProblem[] {
  const moreOn = stored?.moreOn ?? null;
  if (moreOn === null || startDate === stored?.startDate) return [];
  return compareCivilDates(startDate, moreOn) > 0 ? ['start-after-more'] : [];
}

/** What a Loan form is checked against. */
export interface LoanContext {
  /** The Start date: the first Principal row's date. */
  readonly startDate: CivilDate;
  /** The amount can not go below this (`loanFloor`); zero for a new Loan. */
  readonly floor: RunningSum;
  /** This save can't change the amount, so it is not judged against `floor`. */
  readonly amountFixed?: boolean;
  /** The custom term in months the person typed; null when none is chosen. */
  readonly termMonths: number | null;
  /** The Accounts the Loan's Account is checked against. */
  readonly accounts: readonly Account[];
  readonly books: readonly Book[];
  /** The Account the saved Loan already uses, kept even if closed since; null for a new Loan. */
  readonly storedAccountId?: AccountId | null | undefined;
  /** The Book the saved Loan is already in, kept even if archived since; null for a new Loan. */
  readonly storedBookId?: BookId | null | undefined;
  /** The saved plan when editing; absent for a new Loan. */
  readonly stored?: StoredPlan | undefined;
}

type StartFields = Pick<Loan, 'currency' | 'startMode' | 'accountId' | 'countedCategoryId'>;

/** 02 §4.8.3: a No-account Loan has its counted Category; an account Loan has an Account and none. */
function startModeProblems(loan: StartFields, ctx: LoanContext): LoanProblem[] {
  if (loan.startMode === 'none')
    return loan.countedCategoryId === null ? ['category-required'] : [];
  const { accountId } = loan;
  const problems: LoanProblem[] = loanAccountProblems({
    currency: loan.currency,
    accountId,
    accounts: ctx.accounts,
    storedAccountId: ctx.storedAccountId,
  });
  if (loan.countedCategoryId !== null) problems.push('category-not-allowed');
  return problems;
}

/**
 * An Installments plan with payments made keeps its first due date: true when `next` moves it
 * (a Flexible Loan has none to keep, and a plan turned Flexible has none left).
 */
export function firstDueLocked(
  stored: Pick<StoredPlan, 'planKind' | 'paymentsMade' | 'firstDueDate'>,
  next: Pick<Loan, 'planKind' | 'firstDueDate'>,
): boolean {
  return (
    stored.planKind === 'installments' &&
    next.planKind === 'installments' &&
    stored.paymentsMade > 0 &&
    next.firstDueDate !== stored.firstDueDate
  );
}

/**
 * Editing a plan with payments made: a new count (or a Flexible Loan turned Installments) stays
 * above them; an Installments plan keeps its first due date (a Flexible Loan has none to keep).
 */
function editPlanProblems(
  loan: Pick<Loan, 'planKind' | 'installmentCount' | 'firstDueDate'>,
  stored: StoredPlan | undefined,
): LoanProblem[] {
  if (stored === undefined || loan.planKind !== 'installments') return [];
  const problems: LoanProblem[] = [];
  const { installmentCount: count } = loan;
  if (countChosen(stored, loan) && count !== null && count <= stored.paymentsMade) {
    problems.push('count-below-done');
  }
  if (firstDueLocked(stored, loan)) problems.push('first-due-locked');
  return problems;
}

/**
 * An Installments plan does not fall due before the Loan starts. Checked only while the first due
 * date is open (no payment made), and only where this write sets it: a new Loan, a Flexible Loan
 * turned Installments (a restore that turns the plan back on too), or an edit of one of the two
 * dates. A Loan saved so takes a new name.
 */
export function firstDueBeforeStart(
  { planKind, firstDueDate }: Pick<Loan, 'planKind' | 'firstDueDate'>,
  {
    startDate,
    stored,
  }: Pick<LoanContext, 'startDate'> & {
    readonly stored?:
      Pick<StoredPlan, 'planKind' | 'paymentsMade' | 'firstDueDate' | 'startDate'> | undefined;
  },
): boolean {
  if (planKind !== 'installments' || firstDueDate === null) return false;
  if (compareCivilDates(firstDueDate, startDate) >= 0) return false;
  if (stored === undefined) return true;
  if (stored.paymentsMade > 0) return false;
  return (
    stored.planKind === 'flexible' ||
    firstDueDate !== stored.firstDueDate ||
    (stored.startDate !== null && startDate !== stored.startDate)
  );
}

/**
 * What is left must split into shares of at least one Minor Unit each, over as many as a save makes
 * (`editInstallmentCount`). Only a count the person chose can fail this: a saved plan with the same
 * count always saves.
 */
function splitsLeft(
  principal: MinorUnits,
  count: number,
  { floor, stored }: Pick<LoanContext, 'floor' | 'stored'>,
): boolean {
  if (floor === TOO_LARGE) return true;
  const left = BigInt(principal) - floor;
  const next = { planKind: 'installments', installmentCount: count } as const;
  if (left <= 0n || (stored && !countChosen(stored, next))) return true;
  const toMake = stored ? editInstallmentCount(stored, next, left) : count;
  return toMake === null || toMake < 1 || installmentShares(left, toMake) !== null;
}

/**
 * Every problem found, in a fixed order, each at most once (story 73). The target date matters
 * only on a Flexible Loan; the payment count only on an Installments Loan.
 */
export function validateLoan(
  loan: Pick<
    Loan,
    | 'name'
    | 'currency'
    | 'principal'
    | 'planKind'
    | 'installmentCount'
    | 'firstDueDate'
    | 'targetDate'
    | 'startMode'
    | 'accountId'
    | 'countedCategoryId'
    | 'bookId'
    | 'intervalCount'
    | 'intervalUnit'
    | 'interestCategoryId'
    | 'installmentPaymentAmount'
  >,
  ctx: LoanContext,
): LoanProblem[] {
  const problems: LoanProblem[] = namedAmountProblems({ ...loan, amount: loan.principal });
  problems.push(...startModeProblems(loan, ctx));
  const { bookId } = loan;
  const bookKnown = ctx.books.some((book) => book.id === bookId);
  if (!bookKnown || isBookRefused(bookId, ctx.books, ctx.storedBookId ?? null)) {
    problems.push('book-missing');
  }
  const { floor, stored } = ctx;
  const floorJudged = !ctx.amountFixed && floor !== TOO_LARGE;
  if (floorJudged && loan.principal > 0 && BigInt(loan.principal) < floor) {
    problems.push('amount-below-settled');
  }
  const { termMonths } = ctx;
  if (termMonths !== null && (!Number.isInteger(termMonths) || termMonths < 1)) {
    problems.push('term-invalid');
  }
  const count = loan.installmentCount;
  const countOk =
    count !== null && Number.isInteger(count) && count >= 1 && count <= SERIES_PERIOD_CAP;
  if (loan.planKind === 'installments' && !(countOk && splitsLeft(loan.principal, count, ctx))) {
    problems.push('installment-count-required');
  }
  problems.push(...editPlanProblems(loan, stored), ...startProblems(ctx.startDate, stored));
  if (firstDueBeforeStart(loan, ctx)) problems.push('first-due-before-start');
  const { targetDate } = loan;
  if (
    loan.planKind === 'flexible' &&
    targetDate !== null &&
    compareCivilDates(targetDate, ctx.startDate) < 0
  ) {
    problems.push('target-before-start');
  }
  problems.push(...loanInterestProblems(loan, ctx));
  return problems;
}
