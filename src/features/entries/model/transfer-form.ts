import {
  type Account,
  ACCOUNT_PLACEHOLDER,
  type AccountId,
  AMOUNT_NOT_POSITIVE_TEXT,
  BOOK_REFUSED_TEXT,
  type Book,
  type BookId,
  type CategoryKind,
  type CivilDate,
  type CurrencyInfo,
  type Entry,
  type EntryId,
  editTransfer,
  formatAmount,
  minorUnits,
  newEntryBook,
  newTransfer,
  type NumberMarks,
  standardToTransfer,
  err,
  ok,
  type Result,
  transferEnds,
  type TransferDraft,
  type TransferProblem,
  type UtcMillis,
} from '@/domain';

import type { EntryForm, FormErrors } from './entry-form';
import { type EntryField, readFormAmount } from './entry-messages';
import { transferBooks } from './transfer-books';

/** What the Transfer form holds: both Accounts, the amount and the shared details. */
export interface TransferForm {
  fromId: AccountId | null;
  toId: AccountId | null;
  amountText: string;
  occurredOn: CivilDate;
  /** Whole seconds since midnight; null when no time is set. */
  timeOfDay: number | null;
  title: string;
  note: string;
  /** A Book chosen by hand for each half; null follows that half's Account. */
  fromBookId: BookId | null;
  toBookId: BookId | null;
}

export interface TransferBuildContext {
  accounts: readonly Account[];
  books: readonly Book[];
  /** The one Book the viewed scope shows, for the halves to default to. */
  viewedBook: Book | undefined;
  /** Used for the amount while From is not chosen. */
  fallbackCurrency: CurrencyInfo;
  currencyOf: (account: Account) => CurrencyInfo;
  id: EntryId;
  pairId: EntryId;
  group: string;
  now: UtcMillis;
  /** The saved halves, From first, when editing; null on a new Transfer. */
  halves: readonly [Entry, Entry] | null;
  /** The Standard Entry being turned into a Transfer; null otherwise. */
  convert: Entry | null;
  /** Active decimal/thousands marks; defaults to standard `.`/`,` when omitted. */
  marks?: NumberMarks;
}

export function initialTransferForm(input: {
  today: CivilDate;
  fromId: AccountId | null;
}): TransferForm {
  return {
    fromId: input.fromId,
    toId: null,
    amountText: '',
    occurredOn: input.today,
    timeOfDay: null,
    title: '',
    note: '',
    fromBookId: null,
    toBookId: null,
  };
}

/** The form for a saved Transfer: `pair` is null while the other half is missing. */
export function formFromTransfer(
  half: Entry,
  pair: Entry | null,
  currency: CurrencyInfo,
  marks?: NumberMarks,
): TransferForm {
  const { from, to } = transferEnds(pair === null ? [half] : [half, pair]);
  return {
    fromId: from?.accountId ?? null,
    toId: to?.accountId ?? null,
    amountText: formatAmount(half.amount, currency, marks),
    occurredOn: half.occurredOn,
    timeOfDay: half.timeOfDay,
    title: half.title,
    note: half.note,
    fromBookId: null,
    toBookId: null,
  };
}

/** The fixed text for a Transfer problem, and the field it goes under; null when no field shows it. */
export function transferProblemField(
  problem: TransferProblem,
): { field: EntryField; text: string } | null {
  switch (problem) {
    case 'from-missing':
      return { field: 'account', text: ACCOUNT_PLACEHOLDER };
    case 'to-missing':
    case 'same-account':
    case 'currency-mismatch':
    case 'account-closed':
      return { field: 'toAccount', text: 'Choose an account to move the money to' };
    case 'from-book-archived':
      return { field: 'book', text: BOOK_REFUSED_TEXT };
    case 'to-book-archived':
      return { field: 'toBook', text: BOOK_REFUSED_TEXT };
    case 'amount-not-positive':
      return { field: 'amount', text: AMOUNT_NOT_POSITIVE_TEXT };
    case 'title-too-long':
    case 'note-too-long':
    case 'not-posted':
      // The title and note inputs cap their length, and only a posted Entry is offered the Transfer
      // tab, so the form never sends these.
      return null;
  }
}

/** Builds both halves of the Transfer, or the text to show under each field with a problem. */
export function toTransfer(
  form: TransferForm,
  ctx: TransferBuildContext,
): Result<readonly [Entry, Entry], FormErrors> {
  const from = ctx.accounts.find((account) => account.id === form.fromId) ?? null;
  const to = ctx.accounts.find((account) => account.id === form.toId) ?? null;
  const currency = from === null ? ctx.fallbackCurrency : ctx.currencyOf(from);
  const errors: FormErrors = {};
  const amount = readFormAmount(form.amountText, currency, ctx.marks);
  if (!amount.ok) errors.amount = amount.error;
  const zero = minorUnits(0);
  if (!zero.ok) return err(errors);
  const books = transferBooks(form, ctx);
  const input = {
    id: ctx.id,
    pairId: ctx.pairId,
    group: ctx.group,
    from,
    to,
    amount: { amount: amount.ok ? amount.value : zero.value, currency: currency.code },
    occurredOn: form.occurredOn,
    timeOfDay: form.timeOfDay,
    title: form.title.trim(),
    note: form.note.trim(),
    books: ctx.books,
    viewedBook: ctx.viewedBook,
    fromBookId: books.from,
    toBookId: books.to,
    previousAccounts: ctx.accounts,
    now: ctx.now,
  };
  const built =
    ctx.convert !== null
      ? standardToTransfer(ctx.convert, input)
      : ctx.halves === null
        ? newTransfer(input)
        : editTransfer(ctx.halves, input);
  if (built.ok && amount.ok) return ok(built.value);
  if (!built.ok) {
    for (const problem of built.error) {
      const found = transferProblemField(problem);
      if (found) errors[found.field] ??= found.text;
    }
  }
  return err(errors);
}

/** After "Save & add another": keeps From, To and the date; clears the amount, time, title and note. */
export function afterSaveTransferAndAddAnother(form: TransferForm): TransferForm {
  return { ...form, amountText: '', timeOfDay: null, title: '', note: '' };
}

/** True when the form differs from where the editor started. */
// jscpd:ignore-start -- F9 dirty field list (Leave)
export function isTransferDirty(form: TransferForm, initial: TransferForm): boolean {
  return (
    form.fromId !== initial.fromId ||
    form.toId !== initial.toId ||
    form.amountText !== initial.amountText ||
    form.occurredOn !== initial.occurredOn ||
    form.timeOfDay !== initial.timeOfDay ||
    form.title !== initial.title ||
    form.note !== initial.note ||
    form.fromBookId !== initial.fromBookId ||
    form.toBookId !== initial.toBookId
    // jscpd:ignore-end
  );
}

/** The Transfer's note, riding with an Entry carry until the Note section takes it (`section-carry.ts`). */
export interface CarriedNote {
  note: string;
}

/** Choosing "Transfer" on a new Entry: its amount, date, time, title, note and Account carry over (Account becomes From). */
export function transferCarryFromEntry(form: EntryForm, note: string): Partial<TransferForm> {
  return {
    fromId: form.accountId,
    amountText: form.amountText,
    occurredOn: form.occurredOn,
    timeOfDay: form.timeOfDay,
    title: form.title,
    note,
  };
}

/** Choosing Expense or Income on a new Transfer: the shared fields carry over, From becomes the Account. */
export function entryCarryFromTransfer(
  form: TransferForm,
  mode: CategoryKind,
  ctx: { accounts: readonly Account[]; books: readonly Book[]; viewedBook: Book | undefined },
): Partial<EntryForm> & CarriedNote {
  const account = ctx.accounts.find((a) => a.id === form.fromId);
  const bookId: BookId = newEntryBook(account, ctx.books, ctx.viewedBook);
  return {
    mode,
    accountId: form.fromId,
    amountText: form.amountText,
    occurredOn: form.occurredOn,
    timeOfDay: form.timeOfDay,
    title: form.title,
    note: form.note,
    bookId,
    bookPickedByHand: false,
  };
}

/** The form Duplicate starts from: the saved Transfer's Accounts, amount, title and note, dated today. */
export function formFromDraft(
  draft: TransferDraft,
  currency: CurrencyInfo,
  marks?: NumberMarks,
): TransferForm {
  return {
    fromId: draft.fromId,
    toId: draft.toId,
    amountText: formatAmount(draft.amount.amount, currency, marks),
    occurredOn: draft.occurredOn,
    timeOfDay: draft.timeOfDay,
    title: draft.title,
    note: draft.note,
    fromBookId: null,
    toBookId: null,
  };
}
