import { civilDate, civilDateParts, compareCivilDates, type CivilDate } from '../dates/civil-date';
import { startOfMonth } from '../dates/start-of-month';
import type { MonthTotalsGroup } from '../entries/filter-totals';
import { signedAmount } from '../money/money';
import {
  addToSum,
  addTotalAmounts,
  isTooLarge,
  negateTotal,
  type RunningSum,
  TOO_LARGE,
  totalFromSum,
  type TotalAmount,
} from '../money/total-amount';

export interface AccountYearMonth {
  /** The first day of the month. */
  readonly month: CivilDate;
  readonly closing: TotalAmount;
  readonly change: TotalAmount;
  readonly note: 'no-activity' | 'first-activity' | null;
  readonly tag: 'highest' | 'lowest' | null;
}

export interface AccountYearHighLow {
  readonly months: CivilDate[];
  readonly amount: TotalAmount;
}

export interface AccountYearStats {
  readonly opened: TotalAmount;
  readonly ytdChange: TotalAmount;
  /** Null when every month closes the same (no high or low to show). */
  readonly high: AccountYearHighLow | null;
  readonly low: AccountYearHighLow | null;
}

/** What one group does to the balance: every kind counts, inflow plus, outflow minus (ADR 0028). */
function movementOf(group: MonthTotalsGroup): TotalAmount {
  if (isTooLarge(group.amount)) return TOO_LARGE;
  return signedAmount({ amount: group.amount, currency: group.currency }, group.direction).amount;
}

export function firstOfMonth(year: number, month: number): CivilDate {
  const date = civilDate(year, month, 1);
  if (!date.ok) throw new RangeError('account-year-month');
  return date.value;
}

/**
 * The signed sum of an Account's Posted Balance Corrections on its first counted day: the balance it
 * opened with, so it is held from the start and is no movement of its month (ADR 0058).
 */
export interface AccountFirstCount {
  readonly on: CivilDate;
  readonly amount: TotalAmount;
}

/**
 * The balance a year opens with: every movement before 1 January of `year`, and the first count when
 * it is dated on or after that day.
 */
export function accountYearOpening(
  year: number,
  groups: readonly MonthTotalsGroup[],
  count: AccountFirstCount | null,
): TotalAmount {
  const january = firstOfMonth(year, 1);
  let sum: RunningSum = 0n;
  for (const group of groups) {
    if (compareCivilDates(group.month, january) >= 0) continue;
    sum = addToSum(sum, movementOf(group));
  }
  if (count !== null && compareCivilDates(count.on, january) >= 0) {
    sum = addToSum(sum, count.amount);
  }
  return totalFromSum(sum);
}

/**
 * Closing balance and change per month of `year`: 12 months for a past year, January to this month
 * for the current year, none for a future one. A too-large group makes its month and every later
 * closing too large.
 */
export function accountYearMonths(input: {
  year: number;
  today: CivilDate;
  groups: readonly MonthTotalsGroup[];
  count: AccountFirstCount | null;
}): AccountYearMonth[] {
  const { year, today, groups, count } = input;
  const now = civilDateParts(today);
  const last = year < now.year ? 12 : year === now.year ? now.month : 0;
  if (last === 0) return [];
  const movements = new Map<CivilDate, RunningSum>();
  let first: CivilDate | null = null;
  for (const group of groups) {
    if (first === null || compareCivilDates(group.month, first) < 0) first = group.month;
    const sum = movements.get(group.month) ?? 0n;
    movements.set(group.month, addToSum(sum, movementOf(group)));
  }
  if (count !== null) {
    // Its month's group holds the first count too, and the opening already has it.
    const month = startOfMonth(count.on);
    movements.set(month, addToSum(movements.get(month) ?? 0n, count.amount, true));
  }
  let closing: TotalAmount = accountYearOpening(year, groups, count);
  const months: AccountYearMonth[] = [];
  for (let m = 1; m <= last; m += 1) {
    const month = firstOfMonth(year, m);
    const change = totalFromSum(movements.get(month) ?? 0n);
    closing = addTotalAmounts(closing, change);
    const before = first === null || compareCivilDates(month, first) < 0;
    const note = before ? 'no-activity' : month === first ? 'first-activity' : null;
    months.push({ month, closing, change, note, tag: null });
  }
  const numbers = months.map((m) => m.closing).filter((c): c is number => !isTooLarge(c));
  const high = Math.max(...numbers);
  const low = Math.min(...numbers);
  if (high === low) return months;
  return months.map((m) => ({
    ...m,
    tag: m.closing === high ? 'highest' : m.closing === low ? 'lowest' : null,
  }));
}

function extreme(
  months: readonly AccountYearMonth[],
  pick: 'high' | 'low',
): AccountYearHighLow | null {
  const numbers = months.map((m) => m.closing).filter((c): c is number => !isTooLarge(c));
  if (numbers.length === 0) return { months: [], amount: TOO_LARGE };
  if (Math.max(...numbers) === Math.min(...numbers)) return null;
  const amount = pick === 'high' ? Math.max(...numbers) : Math.min(...numbers);
  return { months: months.filter((m) => m.closing === amount).map((m) => m.month), amount };
}

/** The year's opening, change to date, and highest and lowest closings; null when no month has passed. */
export function accountYearStats(
  months: readonly AccountYearMonth[],
  opening: TotalAmount,
): AccountYearStats | null {
  const last = months[months.length - 1];
  if (last === undefined) return null;
  return {
    opened: opening,
    ytdChange: addTotalAmounts(last.closing, negateTotal(opening)),
    high: extreme(months, 'high'),
    low: extreme(months, 'low'),
  };
}

/**
 * True when a group is dated in a month after `last`: those Posted sums are in the Account's balance
 * but in no closing shown up to `last`.
 */
export function hasLaterMovement(groups: readonly MonthTotalsGroup[], last: CivilDate): boolean {
  return groups.some((group) => compareCivilDates(group.month, last) > 0);
}

/**
 * The years a person can step through: from the first activity (else this year) to this year. A
 * first activity dated after this year (a future-dated Entry) starts the range at this year.
 */
export function accountYearRange(
  firstMonth: CivilDate | null,
  today: CivilDate,
): { from: number; to: number } {
  const to = civilDateParts(today).year;
  return { from: firstMonth === null ? to : Math.min(civilDateParts(firstMonth).year, to), to };
}
