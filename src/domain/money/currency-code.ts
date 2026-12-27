import { err, ok, type Result } from '../result';

/** An upper-case currency code of 2 to 10 letters or digits. */
export type CurrencyCode = string & { readonly __brand: 'CurrencyCode' };

const CODE_PATTERN = /^[A-Z0-9]{2,10}$/;

/** Trims, upper-cases and checks a code; the only way to make a CurrencyCode. */
export function parseCurrencyCode(text: string): Result<CurrencyCode, 'invalid-currency-code'> {
  const code = text.trim().toUpperCase();
  if (!CODE_PATTERN.test(code)) return err('invalid-currency-code');
  return ok(code as CurrencyCode);
}

/** Orders currency codes A to Z, the order Summary and the Custom Report list them in. */
export const compareCurrencyCodes = (a: CurrencyCode, b: CurrencyCode): number =>
  a < b ? -1 : a > b ? 1 : 0;

/** ISO 4217's "no currency" code: a placeholder while the real currency is not yet known. */
export const NO_CURRENCY = 'XXX' as CurrencyCode;
