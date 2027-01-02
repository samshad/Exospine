import { escapePattern } from './escape-pattern';

/** What the app puts between a sign and the currency symbol after it. */
const AFTER_SIGN = '\u2060';

/**
 * The money text a screen shows, from the text as a person reads it, such as "Net +$5.00 CAD".
 * It never calls the app's formatter, or the tests that use it would prove nothing.
 */
export function moneyText(readable: string): string {
  return readable.replace(/[+\u2212](?=\p{Sc})/gu, (sign) => sign + AFTER_SIGN);
}

/** Matches any text that holds this money text. */
export function moneyMatch(readable: string): RegExp {
  return new RegExp(escapePattern(moneyText(readable)), 'u');
}
