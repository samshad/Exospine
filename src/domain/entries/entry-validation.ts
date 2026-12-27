import type { Account } from '../accounts/account';
import { isBookRefused, type Book } from '../books/book';
import type { Category } from '../categories/category';
import { MAX_TIME_OF_DAY } from '../dates/time-of-day';
import type { CurrencyCode } from '../money/currency-code';
import { MAX_MINOR_UNITS } from '../money/money';
import { err, ok, type Result } from '../result';
import { NOTE_MAX, TITLE_MAX, type Entry } from './entry';
import { EXCLUDED_BUDGETS_MAX } from './excluded-budgets-cap';

export type EntryProblem =
  | 'amount-invalid'
  | 'time-invalid'
  | 'title-too-long'
  | 'note-too-long'
  | 'account-required'
  | 'account-missing'
  | 'account-currency-differs'
  | 'account-closed'
  | 'category-required'
  | 'category-missing'
  | 'category-not-main'
  | 'category-archived'
  | 'subcategory-missing'
  | 'subcategory-not-under-category'
  | 'subcategory-archived'
  | 'book-archived'
  | 'equivalent-incomplete'
  | 'budget-missing'
  | 'budget-currency'
  | 'excluded-budgets-too-many';

export interface EntryContext {
  readonly accounts: readonly Account[];
  readonly categories: readonly Category[];
  /** Every Book: an archived one takes no new Entry. */
  readonly books: readonly Book[];
  /** The Entry as stored; null for a new Entry. */
  readonly stored: Entry | null;
  /** The Budgets a link may point to; when absent, the link is not checked. */
  readonly budgets?: readonly { readonly id: string; readonly currency: CurrencyCode }[];
}

/** The problems of the Account checks. */
export type EntryAccountProblem = Extract<
  EntryProblem,
  'account-required' | 'account-missing' | 'account-currency-differs' | 'account-closed'
>;

/** The account checks of 02 §4.4: present, known, in the Entry's currency, open unless already stored. */
export function accountProblems(
  entry: Pick<Entry, 'accountId' | 'currency'>,
  ctx: Pick<EntryContext, 'accounts'> & { readonly stored: Pick<Entry, 'accountId'> | null },
): EntryAccountProblem[] {
  if (entry.accountId === null) return ['account-required'];
  const account = ctx.accounts.find((a) => a.id === entry.accountId);
  if (!account) return ['account-missing'];
  const problems: EntryAccountProblem[] = [];
  if (account.currency !== entry.currency) problems.push('account-currency-differs');
  if (account.isClosed && ctx.stored?.accountId !== account.id) problems.push('account-closed');
  return problems;
}

/** The Category and Subcategory checks of 02 §4.4; a Loan row shares them when it carries a Category. */
export function categoryProblems(entry: Entry, ctx: EntryContext): EntryProblem[] {
  const problems: EntryProblem[] = [];
  const category =
    entry.categoryId === null ? null : ctx.categories.find((c) => c.id === entry.categoryId);
  if (entry.categoryId === null) problems.push('category-required');
  else if (!category) problems.push('category-missing');
  else {
    if (category.parentId !== null) problems.push('category-not-main');
    if (category.isArchived && ctx.stored?.categoryId !== category.id) {
      problems.push('category-archived');
    }
  }
  if (entry.subcategoryId === null) return problems;
  const sub = ctx.categories.find((c) => c.id === entry.subcategoryId);
  if (!sub) {
    problems.push('subcategory-missing');
    return problems;
  }
  if (sub.parentId === null || sub.parentId !== entry.categoryId) {
    problems.push('subcategory-not-under-category');
  }
  if (sub.isArchived && ctx.stored?.subcategoryId !== sub.id) problems.push('subcategory-archived');
  return problems;
}

/** The Book check of 02 §4.4 rule 3; a Loan row shares it. */
export function bookProblems(
  entry: Pick<Entry, 'bookId'>,
  ctx: Pick<EntryContext, 'books' | 'stored'>,
): 'book-archived'[] {
  return isBookRefused(entry.bookId, ctx.books, ctx.stored?.bookId ?? null)
    ? ['book-archived']
    : [];
}

/** The Budget link rule (story 68): the Budget exists and uses the Entry's currency. CSV import shares it. */
export function budgetLinkProblems(
  manualBudgetId: string | null,
  currency: CurrencyCode,
  budgets: readonly { readonly id: string; readonly currency: CurrencyCode }[],
): EntryProblem[] {
  if (manualBudgetId === null) return [];
  const linked = budgets.find((b) => b.id === manualBudgetId);
  if (!linked) return ['budget-missing'];
  return linked.currency === currency ? [] : ['budget-currency'];
}

function budgetProblems(entry: Entry, ctx: EntryContext): EntryProblem[] {
  if (ctx.budgets === undefined) return [];
  return budgetLinkProblems(entry.manualBudgetId, entry.currency, ctx.budgets);
}

/** The amount, time, title and note checks every Entry shares (02 §4.4). */
export function entryFieldProblems(entry: Entry): EntryProblem[] {
  const problems: EntryProblem[] = [];
  if (!Number.isInteger(entry.amount) || entry.amount < 0 || entry.amount > MAX_MINOR_UNITS) {
    problems.push('amount-invalid');
  }
  if (
    entry.timeOfDay !== null &&
    (!Number.isInteger(entry.timeOfDay) || entry.timeOfDay < 0 || entry.timeOfDay > MAX_TIME_OF_DAY)
  ) {
    problems.push('time-invalid');
  }
  if (entry.title.length > TITLE_MAX) problems.push('title-too-long');
  if (entry.note.length > NOTE_MAX) problems.push('note-too-long');
  return problems;
}

/** The Equivalent pair is both or neither (02 §4.1.6). */
export function equivalentProblems(entry: Entry): EntryProblem[] {
  return (entry.equivalentAmount === null) !== (entry.equivalentCurrency === null)
    ? ['equivalent-incomplete']
    : [];
}

/** Every problem with a Standard Entry (02 §4.4), in the order of `EntryProblem`. A closed Account, archived Category or archived Book is fine when `stored` already uses it. */
export function validateStandardEntry(
  entry: Entry,
  ctx: EntryContext,
): Result<Entry, readonly EntryProblem[]> {
  const problems: EntryProblem[] = [
    ...entryFieldProblems(entry),
    ...accountProblems(entry, ctx),
    ...categoryProblems(entry, ctx),
    ...bookProblems(entry, ctx),
    ...equivalentProblems(entry),
    ...budgetProblems(entry, ctx),
  ];
  if (entry.excludedBudgetIds.length > EXCLUDED_BUDGETS_MAX) {
    problems.push('excluded-budgets-too-many');
  }
  return problems.length === 0 ? ok(entry) : err(problems);
}
