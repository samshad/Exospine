import type { EntryBuildContext } from './entry-form';
import {
  ACCOUNT_PLACEHOLDER,
  AMOUNT_NOT_POSITIVE_TEXT,
  amountMessage,
  BOOK_REFUSED_TEXT,
  type CurrencyInfo,
  type EntryProblem,
  type EquivalentProblem,
  err,
  evaluateAmountExpression,
  EXCLUDED_BUDGETS_MAX,
  type MinorUnits,
  NOTE_MAX,
  type NumberMarks,
  ok,
  type Result,
} from '@/domain';
import { CHOOSE_CATEGORY_TEXT } from '@/domain/loans/loan-interest-text';

/** Shown in the Account picker when the Entry's Account no longer exists. */
export const ACCOUNT_MISSING_TEXT = 'Account missing';

/** The empty title field of the Entry and Transfer forms. */
export const TITLE_PLACEHOLDER = 'Add a title, or leave blank';

/** The editor dialog's title for a saved Entry or Transfer. */
export const EDIT_ENTRY_TEXT = 'Edit entry';

/** The editor dialog's title for a new one. */
export const NEW_ENTRY_TEXT = 'New entry';

/** The toast after copying an Entry off a Closed Account. */
export const copiedText = (target: { readonly name: string }) =>
  `Copied to ${target.name}. The original stays in the closed account.`;

/** On a Transfer, "book" is the From Book and "toBook" the To Book. */
export type EntryField =
  | 'amount'
  | 'date'
  | 'account'
  | 'toAccount'
  | 'category'
  | 'book'
  | 'toBook'
  | 'budget'
  | 'general';

/** Shown when a problem has no field of its own, so Save still says why it did not save. */
export const GENERAL_PROBLEM_TEXT = 'Something is wrong with this entry. Check it and try again.';

/** The field an Entry problem belongs under, and its fixed text; null for problems with no field here. */
export function problemMessage(problem: EntryProblem): { field: EntryField; text: string } | null {
  if (problem === 'amount-invalid') return { field: 'amount', text: AMOUNT_NOT_POSITIVE_TEXT };
  if (problem.startsWith('account-')) return { field: 'account', text: ACCOUNT_PLACEHOLDER };
  if (problem.startsWith('category-') || problem.startsWith('subcategory-')) {
    return { field: 'category', text: CHOOSE_CATEGORY_TEXT };
  }
  if (problem === 'book-archived') return { field: 'book', text: BOOK_REFUSED_TEXT };
  if (problem === 'budget-missing') {
    return { field: 'budget', text: 'This budget no longer exists. Remove the link to save.' };
  }
  if (problem === 'budget-currency') {
    return { field: 'budget', text: 'This budget uses another currency. Remove the link to save.' };
  }
  if (problem === 'excluded-budgets-too-many') {
    const text = `An entry can skip at most ${String(EXCLUDED_BUDGETS_MAX)} budgets.`;
    return { field: 'budget', text };
  }
  return null;
}

/** The amount typed in the form's Amount field, or the text to show under it. */
export function readFormAmount(
  text: string,
  currency: CurrencyInfo,
  marks?: NumberMarks,
): Result<MinorUnits, string> {
  const read = evaluateAmountExpression(text, currency, marks);
  return read.ok ? ok(read.value.amount) : err(amountMessage(read.error, currency, marks));
}

/** The fixed text under the Equivalent field for a problem reading it. */
export function equivalentMessage(
  problem: EquivalentProblem,
  currency: CurrencyInfo | null,
  marks?: NumberMarks,
): string {
  if (problem === 'half-set') return 'Enter both an amount and a currency, or leave both empty.';
  if (problem === 'same-currency') return 'Choose a different currency from the entry.';
  if (problem === 'not-positive') return AMOUNT_NOT_POSITIVE_TEXT + '.';
  // An amount problem only arises once a currency is chosen.
  return currency === null
    ? AMOUNT_NOT_POSITIVE_TEXT
    : amountMessage(problem.code, currency, marks);
}

export { ENTRIES_LOAD_FAILED_TEXT as LOAD_FAILED_LIST_TEXT } from '@/shared/lib/load-texts';

/** The note field's text when it runs past the limit. */
export const noteTooLongText = () => `Keep the note under ${String(NOTE_MAX)} characters`;

/** Under "This is a refund", while it is on for an expense (#692). */
export const REFUND_NOTE_TEXT =
  'Money back from a shop or a friend. You pay 80.00 for dinner and a friend gives you 40.00 back: 40.00 is spent in the end.';

/** The Entries header's links to the scheduled pages. */
export const CALENDAR_LINK_TEXT = 'Calendar';
export { SCHEDULED_TEXT as SCHEDULED_LINK_TEXT } from '@/shared/lib/common-texts';
export { SUBSCRIPTIONS_TEXT as SUBSCRIPTIONS_LINK_TEXT } from '@/shared/lib/common-texts';

/** The field errors of a failed check: the first message of each field, the rest under "general". */
export function problemErrors<Problem extends string>(
  problems: readonly Problem[],
  messageOf: (problem: Problem) => { field: EntryField; text: string } | null,
  errors: Partial<Record<EntryField, string>>,
): Partial<Record<EntryField, string>> {
  for (const problem of problems) {
    const message = messageOf(problem);
    errors[message?.field ?? 'general'] ??= message?.text ?? GENERAL_PROBLEM_TEXT;
  }
  return errors;
}

/** What `validateStandardEntry` and `validateLoanRow` read of the build context. */
export function validationContext(ctx: EntryBuildContext) {
  return {
    accounts: ctx.accounts,
    categories: ctx.categories,
    books: ctx.books,
    stored: ctx.stored,
    ...(ctx.budgets === undefined ? {} : { budgets: ctx.budgets }),
  };
}
