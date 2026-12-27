import { err, ok, type Result } from '../result';
import type { CurrencyCode } from './currency-code';
import { MAX_MINOR_UNITS, type MinorUnits } from './money';

export const TOO_LARGE = 'too-large';
export type TooLarge = typeof TOO_LARGE;

/** A sum of signed Minor Units: exact, or too large to count (beyond ±(2^53 − 1)). */
export type TotalAmount = number | TooLarge;

/** A total in one currency. */
export interface CurrencyTotal {
  readonly currency: CurrencyCode;
  readonly amount: TotalAmount;
}

export function isTooLarge(amount: TotalAmount): amount is TooLarge {
  return amount === TOO_LARGE;
}

/** A whole sum of Minor Units held at the largest one a row can store; too large reads as that largest. */
export function clampedMinorUnits(sum: bigint | TotalAmount): MinorUnits {
  if (sum === TOO_LARGE) return MAX_MINOR_UNITS as MinorUnits;
  return Number(sum > BigInt(MAX_MINOR_UNITS) ? BigInt(MAX_MINOR_UNITS) : sum) as MinorUnits;
}

/** An exact sum as a total: too large past ±(2^53 − 1); `-0` reads as `0`. */
export function totalFromBigInt(sum: bigint): TotalAmount {
  const max = BigInt(MAX_MINOR_UNITS);
  if (sum > max || sum < -max) return TOO_LARGE;
  const n = Number(sum);
  return n === 0 ? 0 : n;
}

/** An exact running sum, or too large once any part was (too large wins and stays). */
export type RunningSum = bigint | TooLarge;

/** Adds (or subtracts) a total to a running sum; a too-large part makes the sum too large. */
export function addToSum(sum: RunningSum, amount: TotalAmount, subtract = false): RunningSum {
  if (sum === TOO_LARGE || isTooLarge(amount)) return TOO_LARGE;
  return subtract ? sum - BigInt(amount) : sum + BigInt(amount);
}

/** A running sum as a total: too large stays too large, an exact sum past the limit becomes it. */
export function totalFromSum(sum: RunningSum): TotalAmount {
  return sum === TOO_LARGE ? TOO_LARGE : totalFromBigInt(sum);
}

/** The sum of money parts; one too large to count makes the sum too large. */
export const sumTotals = (parts: readonly TotalAmount[]): TotalAmount =>
  totalFromSum(parts.reduce<RunningSum>((sum, part) => addToSum(sum, part), 0n));

/** Adds two totals; too large when either is, or the sum overflows. */
export function addTotalAmounts(a: TotalAmount, b: TotalAmount): TotalAmount {
  return totalFromSum(addToSum(isTooLarge(a) ? TOO_LARGE : BigInt(a), b));
}

/** The opposite sign; too large stays too large. */
export function negateTotal(amount: TotalAmount): TotalAmount {
  if (isTooLarge(amount)) return TOO_LARGE;
  return amount === 0 ? 0 : -amount;
}

/** A bar's height in a chart: a zero and a too-large total draw no bar. */
export const barOf = (amount: TotalAmount): number | null =>
  isTooLarge(amount) || amount === 0 ? null : amount;

/** True when any total in the list is too large (nulls are skipped). */
export function anyTooLarge(amounts: Iterable<TotalAmount | null>): boolean {
  for (const amount of amounts) if (amount !== null && isTooLarge(amount)) return true;
  return false;
}

/** Adds two totals of the same currency; a too-large part or an overflowing sum is too large. */
export function addTotals(
  a: CurrencyTotal,
  b: CurrencyTotal,
): Result<CurrencyTotal, 'currency-mismatch'> {
  if (a.currency !== b.currency) return err('currency-mismatch');
  return ok({ amount: addTotalAmounts(a.amount, b.amount), currency: a.currency });
}
