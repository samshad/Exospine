import type { RepeatUnit } from '../entries/entry';
import type { MinorUnits } from '../money/money';
import { divideRoundHalfAwayFromZero } from '../money/rounding';
import { totalFromBigInt, type TotalAmount } from '../money/total-amount';

/**
 * What a repeating amount costs in one month, in Minor Units (02 §4.6.9, §6.15): daily x 365.25,
 * weekly x 52, monthly x 12, yearly x 1, divided by the repeat count, then by 12, rounded half
 * away from zero. A missing or unknown repeat counts zero.
 */
export function monthlyEquivalent(
  amount: MinorUnits,
  every: number | null,
  unit: RepeatUnit | null,
): TotalAmount {
  if (every === null || unit === null || !Number.isInteger(every) || every < 1) return 0;
  const n = BigInt(amount);
  const count = BigInt(every);
  switch (unit) {
    case 'daily':
      return totalFromBigInt(divideRoundHalfAwayFromZero(n * 36525n, 1200n * count));
    case 'weekly':
      return totalFromBigInt(divideRoundHalfAwayFromZero(n * 52n, 12n * count));
    case 'monthly':
      return totalFromBigInt(divideRoundHalfAwayFromZero(n, count));
    case 'yearly':
      return totalFromBigInt(divideRoundHalfAwayFromZero(n, 12n * count));
    default:
      return 0;
  }
}
