import {
  type Account,
  type AccountId,
  bookForNewEntry,
  type Book,
  type Budget,
  type BookId,
  type Category,
  type CategoryId,
  type CategoryKind,
  type CivilDate,
  type CurrencyInfo,
  directionFor,
  type Entry,
  type EntryId,
  err,
  formatAmount,
  isLoanKind,
  isRefundOf,
  kindOfDirection,
  type Loan,
  newStandardEntry,
  type NumberMarks,
  ok,
  type Result,
  type UtcMillis,
  validateStandardEntry,
} from '@/domain';

import { buildLoanRowFromForm } from './entry-loan-form';
import {
  type EntryField,
  problemErrors,
  validationContext,
  problemMessage,
  readFormAmount,
} from './entry-messages';

/** Expense or Income: the same two words as a Category's kind. */
export type EntryMode = CategoryKind;

export interface EntryForm {
  mode: EntryMode;
  amountText: string;
  date: CivilDate;
  title: string;
  accountId: AccountId | null;
  categoryId: CategoryId | null;
  subcategoryId: CategoryId | null;
  /** Flips the Entry's Direction against its Category's Kind. */
  isRefund: boolean;
  /** Whole seconds since midnight; null when no time is set. */
  timeOfDay: number | null;
  bookId: BookId;
  /** True once the person chose the Book; Account changes then leave it alone. */
  bookPickedByHand: boolean;
  /** The Category (and Subcategory) now set came from a Saved Title, not from the person. */
  categoryWasAutoFilled: boolean;
  /** The person has typed in the title since the editor opened. */
  titleChanged: boolean;
}

export type FormErrors = Partial<Record<EntryField, string>>;

export interface EntryBuildContext {
  accounts: readonly Account[];
  categories: readonly Category[];
  /** Every Budget; with it the Manual link is checked (02 §4.1.5). */
  budgets?: readonly Budget[];
  /** Every Loan, once loaded: a loan row's Category is checked against its Loan's start mode (ADR 0036) and interest Category. */
  loans?: readonly (Pick<Loan, 'id' | 'startMode'> & Partial<Pick<Loan, 'interestCategoryId'>>)[];
  books: readonly Book[];
  /** Used for the amount when no Account is chosen yet. */
  fallbackCurrency: CurrencyInfo;
  currencyOf: (account: Account) => CurrencyInfo;
  id: EntryId;
  now: UtcMillis;
  /** The Entry as stored when editing; null for a new Entry. */
  stored: Entry | null;
  /** The one Book the viewed scope shows, for new Entries to default to. */
  viewedBook: Book | undefined;
  /** Active decimal/thousands marks; defaults to standard `.`/`,` when omitted. */
  marks?: NumberMarks;
}

/** The Book a new Entry takes: the Account's default, else the viewed Book, else Home. */
export function newEntryBook(
  account: Account | undefined,
  books: readonly Book[],
  viewedBook: Book | undefined,
): BookId {
  const accountDefaultBook = books.find((book) => book.id === account?.defaultBookId);
  return bookForNewEntry({ accountDefaultBook, viewedBook });
}

export function initialNewForm(input: {
  today: CivilDate;
  defaultAccountId: AccountId | null;
  bookId: BookId;
  /** Income when the address asks for it (a Budget's Side); Expense otherwise. */
  mode?: EntryMode;
}): EntryForm {
  return {
    mode: input.mode ?? 'expense',
    amountText: '',
    date: input.today,
    title: '',
    accountId: input.defaultAccountId,
    categoryId: null,
    subcategoryId: null,
    isRefund: false,
    timeOfDay: null,
    bookId: input.bookId,
    bookPickedByHand: false,
    categoryWasAutoFilled: false,
    titleChanged: false,
  };
}

/** The form for an existing Entry: its Category's Kind sets the mode, and a Direction against it is a refund. */
export function formFromEntry(
  entry: Entry,
  currency: CurrencyInfo,
  categories: readonly Category[],
  marks?: NumberMarks,
): EntryForm {
  const kind = categories.find((category) => category.id === entry.categoryId)?.kind;
  return {
    mode: kind ?? kindOfDirection(entry.direction),
    isRefund: kind !== undefined && isRefundOf(kind, entry.direction, entry.amount),
    subcategoryId: entry.subcategoryId,
    timeOfDay: entry.timeOfDay,
    bookId: entry.bookId,
    bookPickedByHand: false,
    categoryWasAutoFilled: false,
    titleChanged: false,
    amountText: formatAmount(entry.amount, currency, marks),
    date: entry.occurredOn,
    title: entry.title,
    accountId: entry.accountId,
    categoryId: entry.categoryId,
  };
}

/**
 * Builds the Entry to save, or the text to show under each field with a problem. The sections'
 * `patch` is laid on the built Entry before it is checked.
 */
export function buildEntryFromForm(
  form: EntryForm,
  ctx: EntryBuildContext,
  patch: Partial<Entry>,
): Result<Entry, FormErrors> {
  // A Loan link makes the row a loan row, checked by the Loan row rules (02 §4.8).
  if (patch.kind !== undefined && isLoanKind(patch.kind)) {
    return buildLoanRowFromForm(form, ctx, patch);
  }
  const errors: FormErrors = {};
  const account = ctx.accounts.find((a) => a.id === form.accountId);
  const currency = account ? ctx.currencyOf(account) : ctx.fallbackCurrency;

  const amount = readFormAmount(form.amountText, currency, ctx.marks);
  if (!amount.ok) errors.amount = amount.error;
  if (!account) errors.account = 'Choose an account';
  if (form.categoryId === null) errors.category = 'Choose a category';
  if (!amount.ok || !account || form.categoryId === null) return err(errors);

  const entry = newStandardEntry({
    id: ctx.id,
    account,
    categoryId: form.categoryId,
    direction: directionFor(form.mode, form.isRefund),
    amount: amount.value,
    occurredOn: form.date,
    title: form.title.trim(),
    // The Note section's patch sets the note before the Entry is checked.
    note: '',
    bookId: form.bookId,
    now: ctx.now,
  });
  // An edit changes only the editor's fields; tax, links and the rest stay as stored.
  const withExtras: Entry = {
    ...entry,
    subcategoryId: form.subcategoryId,
    timeOfDay: form.timeOfDay,
  };
  const toSave: Entry =
    ctx.stored === null
      ? withExtras
      : {
          ...ctx.stored,
          accountId: entry.accountId,
          categoryId: entry.categoryId,
          direction: entry.direction,
          amount: entry.amount,
          occurredOn: entry.occurredOn,
          title: entry.title,
          subcategoryId: form.subcategoryId,
          timeOfDay: form.timeOfDay,
          bookId: form.bookId,
          updatedAt: ctx.now,
        };
  const checked = validateStandardEntry({ ...toSave, ...patch }, validationContext(ctx));
  if (checked.ok) return ok(checked.value);
  return err(problemErrors(checked.error, problemMessage, errors));
}
