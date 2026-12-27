import type { CategoryId } from '../categories/category';
import { NO_TAX_FIELDS, type Entry } from '../entries/entry';
import {
  accountProblems,
  bookProblems,
  categoryProblems,
  entryFieldProblems,
  equivalentProblems,
  type EntryContext,
  type EntryProblem,
} from '../entries/entry-validation';
import { isLoanKind } from '../entries/entry-facts';
import { err, ok, type Result } from '../result';
import type { EntryId } from '../entries/entry';
import { canCarryFinancedTax } from '../tax/financed-start';
import type { Loan, LoanStartMode } from './loan';

/**
 * A Loan row problem: the shared Entry problems, plus `account-not-allowed` (Forgiveness takes no
 * Account), `category-not-allowed` (a Category or Subcategory where the row carries none),
 * `link-not-allowed` (a Goal or Budget link, which a Loan row clears), `not-loan-row` and
 * `interest-invalid` (interest that is not a whole amount from 1 to the row's amount, or on a row
 * that is no payment on an account Loan).
 */
export type LoanRowProblem =
  | EntryProblem
  | 'not-loan-row'
  | 'interest-invalid'
  | 'account-not-allowed'
  | 'category-not-allowed'
  | 'link-not-allowed';

/** What a Loan row is checked against: the Entry context, and how the Loan started (ADR 0036). */
export interface LoanRowContext extends EntryContext {
  readonly loanStartMode: LoanStartMode;
  /** The Loan's own interest Category, which passes when archived; left out, none does. */
  readonly interestCategoryId?: CategoryId | null | undefined;
  /** The Loan's start row, so that it keeps its tax (ADR 0056). Left out, no row keeps any. */
  readonly start?: {
    readonly rowId: EntryId;
    readonly loan: Pick<Loan, 'direction' | 'startMode' | 'accountId'>;
  };
}

const keepsTax = (entry: Entry, { start, books }: LoanRowContext): boolean =>
  start !== undefined &&
  entry.kind === 'loan-principal' &&
  entry.id === start.rowId &&
  canCarryFinancedTax(start.loan, entry.bookId, books);

const hasInterest = (entry: Entry, { loanStartMode }: LoanRowContext): boolean =>
  entry.loanInterestAmount !== null && entry.kind === 'loan-payment' && loanStartMode === 'account';

/** A payment with interest is filed under its Category like a counted one. */
function interestCategoryProblems(entry: Entry, ctx: LoanRowContext): LoanRowProblem[] {
  const problems = categoryProblems(entry, ctx);
  return entry.categoryId === ctx.interestCategoryId
    ? problems.filter((problem) => problem !== 'category-archived')
    : problems;
}

function interestProblems(entry: Entry, ctx: LoanRowContext): LoanRowProblem[] {
  const interest = entry.loanInterestAmount;
  if (interest === null) return [];
  const fits = Number.isInteger(interest) && interest >= 1 && interest <= entry.amount;
  return fits && hasInterest(entry, ctx) ? [] : ['interest-invalid'];
}

function categoryRuleProblems(entry: Entry, ctx: LoanRowContext): LoanRowProblem[] {
  if (entry.kind === 'loan-principal') {
    return entry.categoryId === null && entry.subcategoryId === null
      ? []
      : ['category-not-allowed'];
  }
  const counted = entry.kind === 'loan-payment' && ctx.loanStartMode === 'none';
  if (counted) return categoryProblems(entry, ctx);
  if (hasInterest(entry, ctx)) return interestCategoryProblems(entry, ctx);
  // A payment with no interest on a Loan that went into an Account has none, whichever Account pays; a Forgiveness has one only when it is counted (Q3).
  if (entry.kind === 'loan-payment') {
    return entry.categoryId === null && entry.subcategoryId === null
      ? []
      : ['category-not-allowed'];
  }
  return entry.categoryId === null && entry.subcategoryId === null
    ? []
    : categoryProblems(entry, ctx);
}

/** The Entry with no tax: a loan row carries none (plan §3 rule 6). */
const withoutTax = (entry: Entry): Entry => ({ ...entry, ...NO_TAX_FIELDS });

/**
 * The Loan row rules of 02 §4.8 and ADR 0036, called beside `validateStandardEntry` (stories 96,
 * 97, 99): a payment on an account Loan has no Category, one on a No-account Loan has the counted
 * Category, whichever Account pays; a Principal row has no Category; a Forgiveness has no Account and a Category only
 * when counted; no Goal or Budget link. An Account, when there is one, and the Book pass the Entry checks.
 * The row it returns carries no tax, but for the start row of `start`.
 */
export function validateLoanRow(
  entry: Entry,
  ctx: LoanRowContext,
): Result<Entry, readonly LoanRowProblem[]> {
  if (!isLoanKind(entry.kind)) return err(['not-loan-row']);
  const problems: LoanRowProblem[] = [...entryFieldProblems(entry)];
  if (entry.kind === 'loan-forgiveness') {
    if (entry.accountId !== null) problems.push('account-not-allowed');
  } else if (entry.accountId !== null) problems.push(...accountProblems(entry, ctx));
  problems.push(
    ...interestProblems(entry, ctx),
    ...categoryRuleProblems(entry, ctx),
    ...bookProblems(entry, ctx),
    ...equivalentProblems(entry),
  );
  if (
    entry.goalId !== null ||
    entry.manualBudgetId !== null ||
    entry.excludedBudgetIds.length > 0
  ) {
    problems.push('link-not-allowed');
  }
  return problems.length === 0
    ? ok(keepsTax(entry, ctx) ? entry : withoutTax(entry))
    : err(problems);
}
