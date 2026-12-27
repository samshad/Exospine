/** True for a whole number between `min` and `max`, both ends included. */
export function isWholeNumberInRange(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

/**
 * A stored whole number between `min` and `max` (both ends included), else `fallback`: no value,
 * a fraction, text or a number outside the range all read as `fallback`.
 */
export function parseWholeNumberInRange(
  text: string | undefined,
  min: number,
  max: number,
  fallback: number,
): number {
  if (text === undefined) return fallback;
  const parsed = Number(text);
  return isWholeNumberInRange(parsed, min, max) ? parsed : fallback;
}
