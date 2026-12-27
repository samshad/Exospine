import type { CurrencyCode } from '../money/currency-code';
import { DEFAULT_MARKS, parseTolerantAmount, type NumberMarks } from '../money/amount-text';
import type { CurrencyInfo } from '../money/currency-registry';
import type { MinorUnits } from '../money/money';

/** One currency's Amount range in Minor Units; null means that side is open. */
export interface AmountBound {
  readonly min: MinorUnits | null;
  readonly max: MinorUnits | null;
}

/**
 * Turns the typed Min and Max into Minor Units for each currency, because an
 * Amount bound applies "in each entry's own currency" (02 §4.4.16). A bound
 * that is empty or does not read as an amount in that currency is ignored.
 */
export function amountBounds(
  min: string,
  max: string,
  currencies: readonly CurrencyCode[],
  info: (code: CurrencyCode) => CurrencyInfo,
  marks: NumberMarks = DEFAULT_MARKS,
): ReadonlyMap<CurrencyCode, AmountBound> {
  const bounds = new Map<CurrencyCode, AmountBound>();
  for (const code of currencies) {
    const currency = info(code);
    const lo = parseTolerantAmount(min, currency, marks);
    const hi = parseTolerantAmount(max, currency, marks);
    bounds.set(code, { min: lo.ok ? lo.value : null, max: hi.ok ? hi.value : null });
  }
  return bounds;
}
