import type { PercentPrecision } from '../money/formatting-settings';
import { addToSum, isTooLarge, totalFromSum, type TotalAmount } from '../money/total-amount';
import type { Budget } from './budget';

/** Under 75 percent is normal, 75 to 99 a warning, 100 and up over (02 §4.6.6). */
export type ProgressBand = 'normal' | 'warning' | 'over';

/** Expense: On track or Over. Income: On track or Reached. */
export type ProgressStatus = 'on-track' | 'over' | 'reached';

/** What a Budget has counted in a period, and what is still scheduled for it (Side-signed). */
export interface BudgetTotals {
  readonly realized: TotalAmount;
  readonly scheduled: TotalAmount;
}

export interface BudgetProgress {
  /** The amount minus what counted; below zero when over. */
  readonly remaining: TotalAmount;
  /**
   * Whole percent of the amount that counted, rounded down so it never reads 100 below the over
   * band (story 3); never below 0; null when a total is too large or the amount is zero.
   */
  readonly ratio: number | null;
  /** The same share in hundredths of a percent, rounded down (exact bigint); null as `ratio` is. */
  readonly hundredths: number | null;
  /** True when the count is past the amount: remaining below zero (02 §4.6.6). */
  readonly overspent: boolean;
  readonly band: ProgressBand | null;
  readonly status: ProgressStatus | null;
  /** True when refunds outweigh the spending (or earning) so the count is below zero (Q2). */
  readonly refundNote: boolean;
}

/** The amount minus what counted; too large when either side is. */
export function remainingOf(budget: Pick<Budget, 'amount'>, counted: TotalAmount): TotalAmount {
  return totalFromSum(addToSum(BigInt(budget.amount), counted, true));
}

/**
 * True when a figure should be drawn as a warning (red): an Expense Budget that is over. Earning
 * past an Income target is good news and keeps the normal colour (02 status by Side).
 */
export function isWarningTone(side: Budget['side'], exceeded: boolean): boolean {
  return side === 'expense' && exceeded;
}

function bandOf(amount: bigint, counted: bigint): ProgressBand {
  if (counted >= amount) return 'over';
  return counted * 100n >= amount * 75n ? 'warning' : 'normal';
}

function statusOf(side: Budget['side'], band: ProgressBand): ProgressStatus {
  if (band !== 'over') return 'on-track';
  return side === 'income' ? 'reached' : 'over';
}

/** The whole percent `counted` is of the amount, rounded down; null when a total is too large or the amount is zero. */
export function ratioOf(budget: Pick<Budget, 'amount'>, counted: TotalAmount): number | null {
  if (isTooLarge(counted) || isTooLarge(remainingOf(budget, counted))) return null;
  const amount = BigInt(budget.amount);
  if (amount === 0n) return null;
  return BigInt(counted) <= 0n ? 0 : Number((BigInt(counted) * 100n) / amount);
}

/** How far along a Budget is. Waiting (scheduled) Entries never change it; use `ratioOf` to show them apart. */
export function budgetProgress(
  budget: Pick<Budget, 'amount' | 'side'>,
  counted: TotalAmount,
): BudgetProgress {
  const remaining = remainingOf(budget, counted);
  if (isTooLarge(counted) || isTooLarge(remaining)) {
    return {
      remaining,
      ratio: null,
      hundredths: null,
      overspent: false,
      band: null,
      status: null,
      refundNote: false,
    };
  }
  const amount = BigInt(budget.amount);
  const done = BigInt(counted);
  const band = bandOf(amount, done);
  const share = (scale: bigint) => (amount === 0n || done <= 0n ? 0n : (done * scale) / amount);
  return {
    remaining,
    ratio: ratioOf(budget, counted),
    hundredths: amount === 0n ? null : Number(share(10000n)),
    overspent: remaining < 0,
    band,
    status: statusOf(budget.side, band),
    refundNote: counted < 0,
  };
}

/**
 * The Budget percent the badge shows, floored at the chosen Percentage precision (0 to 2): 99.996%
 * reads 99, 99.9 or 99.99, never 100 below the over band. Null when there is no share.
 */
export function budgetPercent(
  progress: Pick<BudgetProgress, 'hundredths'>,
  precision: PercentPrecision,
): number | null {
  if (progress.hundredths === null) return null;
  const step = 10 ** (2 - precision);
  return Math.floor(progress.hundredths / step) / 10 ** precision;
}
