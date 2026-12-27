/**
 * Divides whole numbers and rounds half away from zero (2.5 -> 3, -2.5 -> -3).
 * The one rounding helper; all callers use whole-number (bigint) math.
 */
export function divideRoundHalfAwayFromZero(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new RangeError('Cannot divide by zero');
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  let quotient = n / d;
  if ((n % d) * 2n >= d) quotient += 1n;
  return negative ? -quotient : quotient;
}

/** Divides positive whole numbers and rounds up (10000 / 3 -> 3334): equal shares that never fall short. */
export function divideRoundUp(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n || denominator <= 0n) throw new RangeError('Needs positive values');
  return (numerator + denominator - 1n) / denominator;
}
