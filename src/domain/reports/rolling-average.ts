import { averageOf } from '../budgets/history';
import type { CivilDate } from '../dates/civil-date';
import { monthsBetween } from '../dates/date-steps';
import { divideRoundHalfAwayFromZero } from '../money/rounding';
import { isTooLarge, type TotalAmount } from '../money/total-amount';

/** The look-back choices of the Category report, in months (ADR 0029). */
export const LOOK_BACKS = [3, 6, 12, 24] as const;
export type LookBack = (typeof LOOK_BACKS)[number];
export const DEFAULT_LOOK_BACK: LookBack = 12;

/**
 * How many of the `lookBack` months before `month` fall on or after the month of the first Posted
 * Entry (ADR 0029); 0 when there is none or it sits in `month` or later.
 */
export function averageDivisor(
  month: CivilDate,
  lookBack: LookBack,
  firstPosted: CivilDate | null,
): number {
  if (firstPosted === null) return 0;
  return Math.max(0, Math.min(lookBack, monthsBetween(firstPosted, month)));
}

/**
 * The mean of the last `divisor` months of `prior` (oldest first), half away from zero; null when
 * the divisor is 0.
 */
export function rollingAverage(prior: readonly TotalAmount[], divisor: number): TotalAmount | null {
  if (divisor <= 0) return null;
  return averageOf(prior.slice(-divisor));
}

/** How a month compares with its average: new, no comparison, or a whole percent. */
export type ChangeLabel =
  | { readonly kind: 'new' }
  | { readonly kind: 'none' }
  | { readonly kind: 'percent'; readonly value: number };

/**
 * An average of 0 or less counts as no base, so nothing divides by it: money now is `new`, none is
 * `none`. A too-large side gives `none`.
 */
export function changeLabel(current: TotalAmount, average: TotalAmount | null): ChangeLabel {
  if (isTooLarge(current) || (average !== null && isTooLarge(average))) return { kind: 'none' };
  if (average === null || average <= 0) return current > 0 ? { kind: 'new' } : { kind: 'none' };
  const change = divideRoundHalfAwayFromZero(
    (BigInt(current) - BigInt(average)) * 100n,
    BigInt(average),
  );
  return { kind: 'percent', value: Number(change) };
}
