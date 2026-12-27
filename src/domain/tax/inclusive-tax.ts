import type { MinorUnits } from '../money/money';
import { divideRoundHalfAwayFromZero } from '../money/rounding';
import { err, ok, type Result } from '../result';
import type { TaxRate } from './tax-rate';

/**
 * The tax already inside a tax-inclusive amount:
 * amount x rate / (100 + rate), rounded half away from zero.
 * Rates are thousandths of a percent, so the divisor is 100_000 + rate.
 */
export function inclusiveTax(amount: MinorUnits, rate: TaxRate): MinorUnits {
  const tax = divideRoundHalfAwayFromZero(BigInt(amount) * BigInt(rate), 100_000n + BigInt(rate));
  return Number(tax) as MinorUnits;
}

/** The amount before tax. The amount itself is never changed. */
export function preTaxAmount(
  amount: MinorUnits,
  tax: MinorUnits,
): Result<MinorUnits, 'tax-exceeds-amount'> {
  if (tax > amount) return err('tax-exceeds-amount');
  return ok((amount - tax) as MinorUnits);
}
