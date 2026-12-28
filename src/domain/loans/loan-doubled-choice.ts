import type { CivilDate } from '../dates/civil-date';
import type { Entry } from '../entries/entry';
import { dueDateOf } from '../schedule/waiting-window';
import type { Loan } from './loan';
import { type LoanEditLists, loanEditProblems } from './loan-edit-check';
import type { LoanSums } from './loan-edit-plan';
import type { DoubledLoan, InstallmentSet } from './loan-faults';

/** The plan fields of the Loan that must name the set that stays. */
export type LoanTerms = Pick<Loan, 'installmentCount' | 'firstDueDate'>;

/** One way out of a doubled Loan: the rows of `stays` are left as they are, those of `goes` go. */
export interface SetOption {
  readonly stays: InstallmentSet;
  readonly goes: InstallmentSet;
  /** What the Loan's terms become; null when they already fit the set that stays. */
  readonly terms: LoanTerms | null;
}

/**
 * Which set of a doubled Loan stays. `one`: both are the same plan, so there is nothing to choose.
 * `two`: either can stay and they differ, so a person chooses; the older one first. `only`: one
 * can stay, and the other is another plan with another sum. `none`: nothing is safe to remove.
 */
export type DoubledChoice =
  | { readonly kind: 'one' | 'only'; readonly options: readonly [SetOption] }
  | { readonly kind: 'two'; readonly options: readonly [SetOption, SetOption] }
  | { readonly kind: 'none'; readonly options: readonly [] };

const NONE: DoubledChoice = { kind: 'none', options: [] };

const isTwin = (a: Entry, b: Entry): boolean =>
  dueDateOf(a) === dueDateOf(b) &&
  a.amount === b.amount &&
  a.loanInterestAmount === b.loanInterestAmount &&
  a.accountId === b.accountId &&
  a.categoryId === b.categoryId;

/** Every row that stays has its twin among those that go, which are more by the `made` ones at most. */
const isSamePlan = (stays: InstallmentSet, goes: InstallmentSet, made: number): boolean =>
  goes.rows.length - stays.rows.length <= made &&
  stays.rows.every((row) => goes.rows.some((other) => isTwin(row, other)));

/**
 * The Loan's terms for the set that stays: the count is all payments, made and waiting. The first
 * due date is fixed once a payment is made. Null when they are so already.
 */
function termsFor(loan: Loan, stays: InstallmentSet, made: number): LoanTerms | null {
  const [first] = stays.rows;
  const terms: LoanTerms = {
    installmentCount: made + stays.rows.length,
    firstDueDate: made > 0 || first === undefined ? loan.firstDueDate : dueDateOf(first),
  };
  const fit =
    terms.installmentCount === loan.installmentCount && terms.firstDueDate === loan.firstDueDate;
  return fit ? null : terms;
}

/**
 * Which set stays on a doubled Loan, which rows go, and the terms the Loan then has. The one
 * source of all three, for the texts and for the write. `sums` and `startOn` (the Loan's Start
 * date) are of the same read as `fault`. New terms that the Loan's own rules refuse leave `none`.
 */
export function doubledChoice(
  fault: DoubledLoan,
  sums: LoanSums,
  startOn: CivilDate,
  lists: LoanEditLists,
): DoubledChoice {
  const [older, newer] = fault.sets;
  if (!fault.canRemoveSet || older === undefined || newer === undefined) return NONE;
  const { left, made } = fault;
  const option = (stays: InstallmentSet, goes: InstallmentSet): SetOption => ({
    stays,
    goes,
    terms: termsFor(sums.loan, stays, made),
  });
  // A First due date before the Start date or an uneven set does not count: the rows are saved so
  // already, and the repair only removes a double.
  const refused = ({ terms, stays }: SetOption): boolean => {
    if (terms === null) return false;
    const wish = { loan: { ...sums.loan, ...terms }, startOn };
    const problems = loanEditProblems(wish, sums, startOn, stays.rows.length, lists);
    return problems.some(
      (problem) => problem !== 'first-due-before-start' && problem !== 'payment-below-share',
    );
  };

  const keepOlder = option(older, newer);
  const keepNewer = option(newer, older);
  if (older.total === left && newer.total === left && !isSamePlan(older, newer, made)) {
    return refused(keepOlder) || refused(keepNewer)
      ? NONE
      : { kind: 'two', options: [keepOlder, keepNewer] };
  }
  const only = older.total === left ? keepOlder : keepNewer;
  if (refused(only)) return NONE;
  return { kind: isSamePlan(only.stays, only.goes, made) ? 'one' : 'only', options: [only] };
}
