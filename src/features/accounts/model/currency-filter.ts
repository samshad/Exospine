import { type CurrencyCode, parseCurrencyCode } from '@/domain';

/** The `?currency=` choice; null (show all) when absent, malformed or not in use. */
export function chosenCurrency(
  param: string | null,
  currencies: readonly CurrencyCode[],
): CurrencyCode | null {
  if (param === null) return null;
  const parsed = parseCurrencyCode(param);
  return parsed.ok && currencies.includes(parsed.value) ? parsed.value : null;
}

/** The next `?currency=` value after a chip tap; tapping the chosen chip clears it. */
export function nextCurrencyParam(
  current: CurrencyCode | null,
  tapped: CurrencyCode,
): CurrencyCode | null {
  return current === tapped ? null : tapped;
}
