/**
 * #702: a counted balance stays what was counted. For each Account the app remembers its latest
 * Balance Correction and the sum of Posted Entries dated before that day; when that sum moves,
 * there is something to ask. A false question is worse than a missed one: whatever does not fit
 * starts the watch again, or drops it, without a word.
 */
import { type CivilDate, compareCivilDates, parseCivilDate } from '../dates/civil-date';
import { type EntryId, parseEntryId } from '../entries/entry';
import { MAX_MINOR_UNITS } from '../money/money';
import type { TotalAmount } from '../money/total-amount';
import { type AccountId, parseAccountId } from './account';

/** What is remembered of one Account: its latest count, and the sum before the counted day. */
export interface CountedWatch {
  readonly id: EntryId;
  readonly date: CivilDate;
  readonly sumBefore: number;
}

export type CountedWatches = ReadonlyMap<AccountId, CountedWatch>;

/** The stored figures of one counted Account, as they are now. */
export interface CountedNow {
  readonly accountId: AccountId;
  readonly id: EntryId;
  readonly date: CivilDate;
  readonly sumBefore: TotalAmount;
  /** The balance at the end of `date`. */
  readonly balanceOnDate: TotalAmount;
}

export interface CountedQuestion {
  readonly accountId: AccountId;
  readonly date: CivilDate;
  /** The balance at the end of `date` without the change: what "Keep balance" counts. */
  readonly counted: number;
  /** The same balance with the change, as it is stored now. */
  readonly balanceOnDate: number;
  /** The watch to remember for "Use new balance". */
  readonly next: CountedWatch;
}

export interface CountedRead {
  /** In the order of `now`. */
  readonly questions: readonly CountedQuestion[];
  /** What to remember now; an Account with a question keeps its old watch until answered. */
  readonly watches: CountedWatches;
  /** False when `watches` says the same as what was remembered: nothing to write. */
  readonly moved: boolean;
}

function parseWatch(value: unknown): CountedWatch | null {
  if (!Array.isArray(value)) return null;
  const [rawId, rawDate, sumBefore] = value as unknown[];
  if (typeof rawId !== 'string' || typeof rawDate !== 'string') return null;
  const id = parseEntryId(rawId);
  const date = parseCivilDate(rawDate);
  if (!id.ok || !date.ok || !Number.isSafeInteger(sumBefore)) return null;
  return { id: id.value, date: date.value, sumBefore: sumBefore as number };
}

/** The stored text as watches; a broken text is no watch, a broken part drops that Account. */
export function readCountedWatches(text: string | null): CountedWatches {
  const watches = new Map<AccountId, CountedWatch>();
  let stored: unknown;
  try {
    stored = JSON.parse(text ?? '{}');
  } catch {
    return watches;
  }
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return watches;
  for (const [key, value] of Object.entries(stored as Record<string, unknown>)) {
    const accountId = parseAccountId(key);
    const watch = parseWatch(value);
    if (accountId.ok && watch !== null) watches.set(accountId.value, watch);
  }
  return watches;
}

export function writeCountedWatches(watches: CountedWatches): string {
  return JSON.stringify(
    Object.fromEntries(
      [...watches]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([accountId, { id, date, sumBefore }]) => [accountId, [id, date, sumBefore]]),
    ),
  );
}

/** `a` remembers the same count and the same sum as `b`; undefined: nothing remembered. */
export const sameWatch = (a: CountedWatch | undefined, b: CountedWatch): boolean =>
  a?.id === b.id && a.date === b.date && a.sumBefore === b.sumBefore;

const watchOf = ({ id, date, sumBefore }: CountedNow): CountedWatch | null =>
  typeof sumBefore === 'number' ? { id, date, sumBefore } : null;

function questionOf(old: CountedWatch | undefined, now: CountedNow): CountedQuestion | null {
  const next = watchOf(now);
  const { accountId, date, balanceOnDate } = now;
  if (old === undefined || next === null || typeof balanceOnDate !== 'number') return null;
  if (old.id !== next.id || old.date !== next.date || old.sumBefore === next.sumBefore) return null;
  const counted = BigInt(balanceOnDate) - BigInt(next.sumBefore) + BigInt(old.sumBefore);
  const max = BigInt(MAX_MINOR_UNITS);
  if (counted > max || counted < -max) return null;
  return { accountId, date, counted: Number(counted), balanceOnDate, next };
}

/**
 * Compares what was remembered with what is stored now. An Account that is not in `now` (closed,
 * deleted, never counted) or whose figures are too large loses its watch.
 */
export function countedQuestions(
  remembered: CountedWatches,
  now: readonly CountedNow[],
): CountedRead {
  const questions: CountedQuestion[] = [];
  const watches = new Map<AccountId, CountedWatch>();
  for (const account of now) {
    const old = remembered.get(account.accountId);
    const question = questionOf(old, account);
    if (question !== null) questions.push(question);
    const kept = question === null ? watchOf(account) : old;
    if (kept !== null && kept !== undefined) watches.set(account.accountId, kept);
  }
  const moved =
    watches.size !== remembered.size ||
    [...watches].some(([accountId, watch]) => !sameWatch(remembered.get(accountId), watch));
  return { questions, watches, moved };
}

/**
 * The watches after the person counted the Account of `now` on `countedOn` and it is right: a
 * matching count writes no row, so the watch does not move by itself. A day before the latest
 * counted one says nothing about that day, and changes nothing (`remembered` comes back).
 */
export function watchesAfterCount(
  remembered: CountedWatches,
  now: CountedNow,
  countedOn: CivilDate,
): CountedWatches {
  const next = watchOf(now);
  if (next === null || compareCivilDates(countedOn, now.date) < 0) return remembered;
  if (sameWatch(remembered.get(now.accountId), next)) return remembered;
  return new Map(remembered).set(now.accountId, next);
}
