import type { Account } from '../accounts/account';
import type { Book } from '../books/book';
import type { Category } from '../categories/category';
import { compareCivilDates } from '../dates/civil-date';
import { namedAmountProblems } from '../named-amount';
import type { Budget } from './budget';
import { isRepeatLength, REPEAT_CAPS } from './schedule';

export type BudgetProblem =
  | 'name-required'
  | 'amount-not-positive'
  | 'currency-invalid'
  | 'repeat-length-out-of-range'
  | 'end-before-start'
  | 'book-missing'
  | 'account-missing'
  | 'account-currency'
  | 'category-missing'
  | 'categories-overlap';

/** What a Budget is checked against: the stored Books, Accounts and Categories. */
export interface BudgetContext {
  readonly books: readonly Pick<Book, 'id'>[];
  readonly accounts: readonly Pick<Account, 'id' | 'currency'>[];
  readonly categories: readonly Pick<Category, 'id'>[];
  /**
   * The edit of a stored Budget: a pick of a Category that is gone passes, because the write leaves
   * it out or keeps the stored list. "Only selected" still needs a living pick.
   */
  readonly goneCategoriesPass?: boolean;
}

function repeatLengthOk(budget: Budget): boolean {
  const { periodUnit, periodLength } = budget;
  if (!isRepeatLength(periodLength)) return false;
  return periodUnit === 'custom' || periodLength <= REPEAT_CAPS[periodUnit];
}

/**
 * 02 §4.6.4, with the editor's stricter amount rule (03 §2.5.4: above zero). Every problem found,
 * in a fixed order, each at most once; an empty list means the Budget may be saved.
 */
export function validateBudget(budget: Budget, ctx: BudgetContext): BudgetProblem[] {
  const problems: BudgetProblem[] = namedAmountProblems(budget);
  if (!repeatLengthOk(budget)) problems.push('repeat-length-out-of-range');
  if (budget.endDate !== null && compareCivilDates(budget.endDate, budget.startDate) < 0) {
    problems.push('end-before-start');
  }
  if (!ctx.books.some((book) => book.id === budget.bookId)) problems.push('book-missing');
  const accounts = budget.accountIds.map((id) => ctx.accounts.find((a) => a.id === id));
  if (accounts.some((account) => account === undefined)) problems.push('account-missing');
  if (accounts.some((account) => account !== undefined && account.currency !== budget.currency)) {
    problems.push('account-currency');
  }
  const known = new Set(ctx.categories.map((category) => category.id));
  const listed = [...budget.includedCategoryIds, ...budget.excludedCategoryIds];
  const picked = budget.includedCategoryIds;
  const blocked =
    ctx.goneCategoriesPass === true
      ? picked.length > 0 && !picked.some((id) => known.has(id))
      : listed.some((id) => !known.has(id));
  if (blocked) problems.push('category-missing');
  if (budget.includedCategoryIds.some((id) => budget.excludedCategoryIds.includes(id))) {
    problems.push('categories-overlap');
  }
  return problems;
}
