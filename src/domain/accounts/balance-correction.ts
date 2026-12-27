import { type Book, bookForNewEntry, type BookId, bookOrHome } from '../books/book';
import type { CivilDate } from '../dates/civil-date';
import { compareCivilDates } from '../dates/civil-date';
import type { UtcMillis } from '../dates/instant';
import { type Entry, entryDefaults, type EntryId } from '../entries/entry';
import type { Direction } from '../entries/entry-facts';
import { MAX_MINOR_UNITS, type MinorUnits } from '../money/money';
import { err, ok, type Result } from '../result';
import type { Account } from './account';

export type CorrectionProblem = 'future-date' | 'account-closed' | 'too-large';

export type CorrectionPlan =
  | { readonly kind: 'matches' }
  | { readonly kind: 'correction'; readonly direction: Direction; readonly amount: MinorUnits };

export interface CorrectionPlanInput {
  readonly account: Account;
  /** The balance at the end of `date`; 0 for a starting balance (ADR 0013). */
  readonly balanceOnDate: number;
  /** What the user counted; may be negative (credit card). */
  readonly counted: number;
  readonly date: CivilDate;
  readonly today: CivilDate;
}

/**
 * A counted balance is never in the future (ADR 0014): true when the date is after today and is
 * not the one the saved row already has (null for a new correction).
 */
export function isCorrectionDateRefused(
  date: CivilDate,
  today: CivilDate,
  storedDate: CivilDate | null,
): boolean {
  return date !== storedDate && compareCivilDates(date, today) > 0;
}

/** The text beside a date that `isCorrectionDateRefused` refuses. */
export const FUTURE_BALANCE_TEXT = "A counted balance can't be in the future.";

/** Works out the Entry that makes the balance on `date` equal the counted one (ADR 0014). */
export function planBalanceCorrection(
  input: CorrectionPlanInput,
): Result<CorrectionPlan, CorrectionProblem> {
  if (isCorrectionDateRefused(input.date, input.today, null)) return err('future-date');
  if (input.account.isClosed) return err('account-closed');
  const gap = BigInt(input.counted) - BigInt(input.balanceOnDate);
  const max = BigInt(MAX_MINOR_UNITS);
  const abs = (n: bigint): bigint => (n < 0n ? -n : n);
  if (abs(BigInt(input.counted)) > max || abs(gap) > max) return err('too-large');
  if (gap === 0n) return ok({ kind: 'matches' });
  return ok({
    kind: 'correction',
    direction: gap > 0n ? 'inflow' : 'outflow',
    amount: Number(abs(gap)) as MinorUnits,
  });
}

export interface BalanceCorrectionInput {
  readonly id: EntryId;
  readonly account: Account;
  readonly direction: Direction;
  readonly amount: MinorUnits;
  readonly occurredOn: CivilDate;
  readonly title: string;
  readonly now: UtcMillis;
}

export const BALANCE_CORRECTION_TITLE = 'Balance correction';

/** The Posted Balance Correction Entry: no Category, in the Account's Book (Home fallback). */
export function balanceCorrectionEntry(input: BalanceCorrectionInput): Entry {
  const bookId: BookId = bookOrHome(input.account.defaultBookId);
  const title = input.title.trim();
  return {
    id: input.id,
    accountId: input.account.id,
    categoryId: null,
    subcategoryId: null,
    kind: 'balance-correction',
    direction: input.direction,
    status: 'posted',
    amount: input.amount,
    currency: input.account.currency,
    occurredOn: input.occurredOn,
    title: title === '' ? BALANCE_CORRECTION_TITLE : title,
    note: '',
    bookId,
    ...entryDefaults(input.now),
  };
}

/** The Account as a new correction uses it: an archived default Book falls back to Home. */
export function accountForCorrection(account: Account, books: readonly Book[]): Account {
  const accountDefaultBook = books.find((book) => book.id === account.defaultBookId);
  return {
    ...account,
    defaultBookId: bookForNewEntry({ accountDefaultBook, viewedBook: undefined }),
  };
}
