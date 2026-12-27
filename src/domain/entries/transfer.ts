import type { Account } from '../accounts/account';
import { type Book, type BookId, bookForNewEntry, isBookRefused } from '../books/book';
import type { CivilDate } from '../dates/civil-date';
import type { UtcMillis } from '../dates/instant';
import { takesOutWhenTurned } from '../goals/progress';
import type { Money } from '../money/money';
import { err, ok, type Result } from '../result';
import {
  type Entry,
  type EntryId,
  entryDefaults,
  NO_TAX_FIELDS,
  NOTE_MAX,
  TITLE_MAX,
} from './entry';
import { keepsStoredBook } from './entry-account-book';
import { openAccountsIn } from './entry-copy';

export type TransferProblem =
  | 'from-missing'
  | 'to-missing'
  | 'same-account'
  | 'currency-mismatch'
  | 'account-closed'
  | 'from-book-archived'
  | 'to-book-archived'
  | 'amount-not-positive'
  | 'title-too-long'
  | 'note-too-long'
  | 'not-posted';

export interface TransferInput {
  /** The out half's id. */
  readonly id: EntryId;
  /** The in half's id. */
  readonly pairId: EntryId;
  /** The `transferGroup` both halves share. */
  readonly group: string;
  /** Null while the person has not chosen the Account yet. */
  readonly from: Account | null;
  readonly to: Account | null;
  readonly amount: Money;
  readonly occurredOn: CivilDate;
  readonly timeOfDay: number | null;
  readonly title: string;
  readonly note: string;
  readonly books: readonly Book[];
  readonly viewedBook: Book | undefined;
  /** A Book chosen for the From half; left out, the half takes its Account's new-Entry Book. */
  readonly fromBookId?: BookId;
  /** The same for the To half. */
  readonly toBookId?: BookId;
  /** Accounts the saved halves sat on, for `editTransfer` to tell a hand-set Book from a followed one. */
  readonly previousAccounts?: readonly Account[];
  readonly now: UtcMillis;
}

/** Open Accounts in `from`'s currency, other than `from` itself (ADR 0022). */
export function transferTargets(from: Account, accounts: readonly Account[]): Account[] {
  return openAccountsIn(from.currency, accounts, from.id);
}

/** Open Accounts in `to`'s currency, other than `to` itself: the From choices when editing. */
export function transferSources(to: Account, accounts: readonly Account[]): Account[] {
  return transferTargets(to, accounts);
}

function transferProblems(input: TransferInput): TransferProblem[] {
  const { from, to } = input;
  const problems: TransferProblem[] = [];
  if (from === null) problems.push('from-missing');
  if (to === null) problems.push('to-missing');
  if (from !== null && to !== null) {
    if (from.id === to.id) problems.push('same-account');
    else if (from.currency !== to.currency) problems.push('currency-mismatch');
  }
  if (from?.isClosed === true || to?.isClosed === true) problems.push('account-closed');
  if (input.amount.amount <= 0) problems.push('amount-not-positive');
  if (input.title.length > TITLE_MAX) problems.push('title-too-long');
  if (input.note.length > NOTE_MAX) problems.push('note-too-long');
  return problems;
}

/**
 * The two halves of a new Transfer, From (out) first: they share the group, date, time,
 * created time, title and note; each takes the new-Entry Book of its own Account.
 */
export function newTransfer(
  input: TransferInput,
): Result<readonly [Entry, Entry], TransferProblem[]> {
  return withAccounts(input, [null, null], (from, to) => [
    newHalf(input, input.id, from, 'outflow', input.fromBookId),
    newHalf(input, input.pairId, to, 'inflow', input.toBookId),
  ]);
}

function newHalf(
  input: TransferInput,
  id: EntryId,
  account: Account,
  direction: Entry['direction'],
  chosen: BookId | undefined,
): Entry {
  return {
    ...entryDefaults(input.now),
    id,
    accountId: account.id,
    categoryId: null,
    subcategoryId: null,
    kind: 'transfer',
    direction,
    status: 'posted',
    amount: input.amount.amount,
    currency: account.currency,
    occurredOn: input.occurredOn,
    timeOfDay: input.timeOfDay,
    title: input.title,
    note: input.note,
    bookId: chosen ?? newEntryBookOf(account, input),
    transferGroup: input.group,
  };
}

/** Builds the two halves from the input's Accounts when the input is valid, else every problem. */
function withAccounts(
  input: TransferInput,
  /** The Book each half is saved in now, From first; null for a new half. */
  storedBooks: readonly [BookId | null, BookId | null],
  build: (from: Account, to: Account) => readonly [Entry, Entry],
): Result<readonly [Entry, Entry], TransferProblem[]> {
  const problems = transferProblems(input);
  const { from, to } = input;
  if (problems.length > 0 || from === null || to === null) return err(problems);
  const halves = build(from, to);
  if (isBookRefused(halves[0].bookId, input.books, storedBooks[0])) {
    problems.push('from-book-archived');
  }
  if (isBookRefused(halves[1].bookId, input.books, storedBooks[1])) {
    problems.push('to-book-archived');
  }
  return problems.length > 0 ? err(problems) : ok(halves);
}

function newEntryBookOf(account: Account, input: TransferInput): BookId {
  return bookForNewEntry({
    accountDefaultBook: input.books.find((book) => book.id === account.defaultBookId),
    viewedBook: input.viewedBook,
  });
}

/**
 * The two halves of an edited Transfer, in From, To order. Both ids, the group and the created
 * time stay. A half whose Account changed takes its new Account's new-Entry Book only if its Book
 * was following the old Account (`bookFollowsAccountMove`); otherwise, and when the Account did
 * not change, it keeps its stored Book. A Book in the input wins over both.
 */
export function editTransfer(
  halves: readonly [Entry, Entry],
  input: TransferInput,
): Result<readonly [Entry, Entry], TransferProblem[]> {
  return withAccounts(input, [halves[0].bookId, halves[1].bookId], (from, to) => {
    const half = (stored: Entry, account: Account, chosen: BookId | undefined): Entry => ({
      ...stored,
      accountId: account.id,
      amount: input.amount.amount,
      currency: from.currency,
      occurredOn: input.occurredOn,
      timeOfDay: input.timeOfDay,
      title: input.title,
      note: input.note,
      bookId:
        chosen ??
        (keepsStoredBook(stored, account, input.previousAccounts ?? [])
          ? stored.bookId
          : newEntryBookOf(account, input)),
      updatedAt: input.now,
    });
    return [half(halves[0], from, input.fromBookId), half(halves[1], to, input.toBookId)];
  });
}

/**
 * Turns a Standard Entry into a Transfer (ADR 0022): the Entry keeps its id and created time and
 * becomes the From half when it is an outflow, the To half when it is an inflow, on its own
 * Account; the person picks the other Account, and a new half (`input.pairId`) is made there.
 * The kept half loses its Category, Subcategory, tax, Equivalent and Budget links (a Transfer never counts, story 66). Both halves take the
 * new-Entry Book of their Account unless the input names one. `input.id` is not used. The
 * halves come back From first. Only a posted Entry converts: a waiting or skipped one has moved no
 * money, and the new half would be posted. The new half joins the Entry's Series as it stands, so
 * no second next occurrence is made.
 */
export function standardToTransfer(
  entry: Entry,
  input: Omit<TransferInput, 'id'>,
): Result<readonly [Entry, Entry], TransferProblem[]> {
  if (entry.status !== 'posted') return err(['not-posted']);
  const outflow = entry.direction === 'outflow';
  const own = outflow ? input.from : input.to;
  // The kept half sits on the Entry's own Account.
  if (own?.id !== entry.accountId) return err([outflow ? 'from-missing' : 'to-missing']);
  const withEntryId = { ...input, id: entry.id };
  const storedBooks = outflow ? ([entry.bookId, null] as const) : ([null, entry.bookId] as const);
  const goalTakesOut = takesOutWhenTurned(entry);
  return withAccounts(withEntryId, storedBooks, (from, to) => {
    const account = outflow ? from : to;
    const book =
      (outflow ? input.fromBookId : input.toBookId) ?? newEntryBookOf(account, withEntryId);
    const keptHalf: Entry = {
      ...entry,
      categoryId: null,
      subcategoryId: null,
      kind: 'transfer',
      amount: input.amount.amount,
      currency: account.currency,
      occurredOn: input.occurredOn,
      timeOfDay: input.timeOfDay,
      title: input.title,
      note: input.note,
      bookId: book,
      ...NO_TAX_FIELDS,
      equivalentAmount: null,
      equivalentCurrency: null,
      manualBudgetId: null,
      excludedBudgetIds: [],
      transferGroup: input.group,
      goalTakesOut,
      updatedAt: input.now,
    };
    // What the new half shares with the kept one.
    const series = {
      goalTakesOut,
      seriesId: entry.seriesId,
      nextOccurrenceCreated: entry.nextOccurrenceCreated,
    };
    return outflow
      ? [
          keptHalf,
          { ...newHalf(withEntryId, input.pairId, to, 'inflow', input.toBookId), ...series },
        ]
      : [
          { ...newHalf(withEntryId, input.pairId, from, 'outflow', input.fromBookId), ...series },
          keptHalf,
        ];
  });
}
