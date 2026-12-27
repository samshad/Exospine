import type { Account, AccountId } from '../accounts/account';
import { isOnClosedAccount } from '../accounts/account-guards';
import { bookForNewEntry, type Book, type BookId } from '../books/book';
import { hasActiveBusinessBook } from '../books/book-scope';
import { addDays, compareCivilDates, type CivilDate } from '../dates/civil-date';
import type { UtcMillis } from '../dates/instant';
import { err, ok, type Result } from '../result';
import type { CurrencyCode } from '../money/currency-code';
import type { Money } from '../money/money';
import { type Entry, type EntryId, entryDefaults } from './entry';
import { transferLock } from './transfer-halves';

/** What the Book of a copy depends on, besides the Account it goes to. */
interface CopyBooks {
  books: readonly Book[];
  viewedBook: Book | undefined;
}

/** The Book a copy on `target` gets: chosen like a new Entry's on that Account. */
export function bookOfCopy(target: Account, { books, viewedBook }: CopyBooks): BookId {
  const accountDefaultBook = books.find((book) => book.id === target.defaultBookId);
  return bookForNewEntry({ accountDefaultBook, viewedBook });
}

/** The name of `bookOfCopy` to show before copying; null when there is no Business Book to tell apart. */
export function copyBookName(target: Account, ctx: CopyBooks): string | null {
  if (!hasActiveBusinessBook(ctx.books)) return null;
  const bookId = bookOfCopy(target, ctx);
  return ctx.books.find((book) => book.id === bookId)?.name ?? null;
}

/** A copy keeps what describes the spending (tax and Equivalent too) and drops links, schedule and series. */
function freshCopy(entry: Entry, id: EntryId, now: UtcMillis): Entry {
  return {
    ...entry,
    ...entryDefaults(now),
    id,
    taxRateId: entry.taxRateId,
    taxLabel: entry.taxLabel,
    taxRate: entry.taxRate,
    taxAmount: entry.taxAmount,
    taxIsManual: entry.taxIsManual,
    equivalentAmount: entry.equivalentAmount,
    equivalentCurrency: entry.equivalentCurrency,
    timeOfDay: entry.timeOfDay,
  };
}

/**
 * What Duplicate starts from: a plain posted copy dated today with no time. A waiting source
 * (`status === 'scheduled'`) also keeps its kind and repeat, and is dated on its Due date when
 * that is after `today`, else tomorrow; Save then makes it waiting as a new Series (Q6). A paid or
 * skipped source copies as a plain Entry.
 */
function duplicated(entry: Entry, id: EntryId, today: CivilDate, now: UtcMillis): Entry {
  const copy = { ...freshCopy(entry, id, now), status: 'posted' as const, timeOfDay: null };
  if (entry.status !== 'scheduled') return { ...copy, occurredOn: today };
  const due =
    entry.dueOn !== null && compareCivilDates(entry.dueOn, today) > 0 ? entry.dueOn : null;
  return {
    ...copy,
    occurredOn: due ?? addDays(today, 1),
    scheduleKind: entry.scheduleKind,
    repeatEvery: entry.repeatEvery,
    repeatUnit: entry.repeatUnit,
    repeatEndOn: entry.repeatEndOn,
  };
}

/**
 * The unsaved Entry that Duplicate starts from: a new id, dated today, with no time (a waiting
 * source keeps its schedule, see `duplicated`). It keeps the source's Book; an archived Book gives
 * way to the Book a new Entry on that Account takes.
 * Refused for a Balance Correction, a Transfer, a Loan row (plan §3 rule 13: only Standard
 * Entries copy) and any Entry on a Closed Account.
 */
export function duplicateEntry(
  entry: Entry,
  ctx: {
    newId: EntryId;
    today: CivilDate;
    now: UtcMillis;
    accounts: readonly Account[];
    books: readonly Book[];
    viewedBook: Book | undefined;
  },
): Result<Entry, 'not-allowed'> {
  if (entry.kind !== 'standard') return err('not-allowed');
  const home = ctx.accounts.find((account) => account.id === entry.accountId);
  if (home === undefined || isOnClosedAccount(entry, ctx.accounts)) return err('not-allowed');
  const copy = duplicated(entry, ctx.newId, ctx.today, ctx.now);
  const source = ctx.books.find((book) => book.id === entry.bookId);
  if (source?.isArchived !== true) return ok(copy);
  return ok({ ...copy, bookId: bookOfCopy(home, ctx) });
}

/** Open Accounts in `currency`, leaving out the one Account `except` (null leaves none out). */
export function openAccountsIn(
  currency: CurrencyCode,
  accounts: readonly Account[],
  except: AccountId | null,
): Account[] {
  return accounts.filter(
    (account) => !account.isClosed && account.currency === currency && account.id !== except,
  );
}

/** Open Accounts in the Entry's currency, other than the one it sits on (spec 02 §4.4.5). */
export function copyTargets(entry: Entry, accounts: readonly Account[]): Account[] {
  return openAccountsIn(entry.currency, accounts, entry.accountId);
}

/** The Default Account when it is among the targets, else nothing is preselected (story 47). */
export function defaultCopyTarget(targets: readonly Account[]): AccountId | null {
  return targets.find((account) => account.isDefault)?.id ?? null;
}

/**
 * Only a paid (Posted) Standard Entry copies to another Account: a copy of a skipped or waiting
 * one would stand there as a payment nobody made, or as a skipped row with no schedule.
 */
export function canCopyOff(entry: Pick<Entry, 'kind' | 'status'>): boolean {
  return entry.kind === 'standard' && entry.status === 'posted';
}

/**
 * The Entry written when a paid Standard Entry is copied to another Account: a new id and the new
 * Account's currency, with its Book chosen like a new Entry's. The original keeps its date.
 */
export function copyToAccount(
  entry: Entry,
  target: Account,
  ctx: {
    newId: EntryId;
    books: readonly Book[];
    viewedBook: Book | undefined;
    now: UtcMillis;
  },
): Result<Entry, 'not-allowed'> {
  if (!canCopyOff(entry)) return err('not-allowed');
  // The same test `copyTargets` applies, for the one Account picked.
  if (copyTargets(entry, [target]).length === 0) return err('not-allowed');
  return ok({
    ...freshCopy(entry, ctx.newId, ctx.now),
    accountId: target.id,
    currency: target.currency,
    bookId: bookOfCopy(target, ctx),
  });
}

/** What Duplicate on a Transfer prefills: both Accounts, the amount and the shared details, dated today. */
export interface TransferDraft {
  fromId: AccountId;
  toId: AccountId;
  amount: Money;
  title: string;
  note: string;
  occurredOn: CivilDate;
  timeOfDay: null;
  /** The From half copied by the same rule as `duplicateEntry`, for the editor sections to start from. */
  copy: Entry;
}

/**
 * The unsaved Transfer that Duplicate starts from, dated like `duplicateEntry` with no time. `halves` is the
 * saved pair, From first. Refused when a half is on a Closed Account: a locked Transfer is
 * read-only history.
 */
export function duplicateTransfer(
  halves: readonly [Entry, Entry],
  accounts: readonly Account[],
  ctx: { today: CivilDate; newId: EntryId; now: UtcMillis },
): Result<TransferDraft, 'not-allowed'> {
  const [out, into] = halves;
  if (out.kind !== 'transfer' || into.kind !== 'transfer') return err('not-allowed');
  if (out.accountId === null || into.accountId === null) return err('not-allowed');
  // A missing Account does not lock the pair (B2), but a draft needs both Accounts to exist.
  const present = (half: Entry) => accounts.some((account) => account.id === half.accountId);
  if (!present(out) || !present(into)) return err('not-allowed');
  if (transferLock(out, into, accounts) !== 'none') return err('not-allowed');
  const copy = duplicated(out, ctx.newId, ctx.today, ctx.now);
  return ok({
    fromId: out.accountId,
    toId: into.accountId,
    amount: { amount: out.amount, currency: out.currency },
    title: out.title,
    note: out.note,
    occurredOn: copy.occurredOn,
    timeOfDay: null,
    copy,
  });
}
