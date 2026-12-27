import { type CurrencyCode, currencyForRegion } from '@/domain';

/**
 * The currency of the first browser language that names a region (for example
 * `en-CA`). A bare language such as `en` is not guessed: the region is never
 * inferred with `maximize()`.
 */
export function guessDeviceCurrency(languages: readonly string[]): CurrencyCode | undefined {
  for (const tag of languages) {
    try {
      const region = new Intl.Locale(tag).region;
      const currency = region === undefined ? undefined : currencyForRegion(region);
      if (currency !== undefined) return currency;
    } catch {
      // A malformed language tag names no region; try the next one.
    }
  }
  return undefined;
}
