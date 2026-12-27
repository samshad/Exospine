import type { CurrencyCode } from './currency-code';
import type { CurrencyInfo } from './currency-registry';
import { SIGN_JOINER } from './sign-joiner';

const symbols = new Map<CurrencyCode, string | null>();

function lookUpSymbol(code: CurrencyCode): string | null {
  try {
    const parts = new Intl.NumberFormat('en', {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(0);
    const symbol = parts.find((p) => p.type === 'currency')?.value;
    return symbol === undefined || symbol === code ? null : symbol;
  } catch {
    return null;
  }
}

/** The narrow symbol for a currency, or null when it has none (or equals the code). */
export function currencySymbol(code: CurrencyCode): string | null {
  if (!symbols.has(code)) symbols.set(code, lookUpSymbol(code));
  return symbols.get(code) ?? null;
}

/** Resolves the display symbol for a currency, respecting an explicit override or custom symbol. */
export function resolveCurrencySymbol(currency: CurrencyInfo, explicitSymbol?: string): string {
  if (explicitSymbol !== undefined) return explicitSymbol;
  if (currency.symbol !== undefined && currency.symbol !== '') return currency.symbol;
  if (currency.isCustom) return '';
  return currencySymbol(currency.code) ?? '';
}

/** Combines sign, symbol, formatted body and currency code with no double spaces. */
export function assembleMoneyText(
  signedMinor: number,
  body: string,
  currency: CurrencyInfo,
  options: {
    readonly plusSign?: boolean | undefined;
    readonly symbolFirst?: boolean | undefined;
    readonly symbol?: string | undefined;
  },
): string {
  const sign = signedMinor < 0 ? '\u2212' : signedMinor > 0 && options.plusSign ? '+' : '';
  const sym = resolveCurrencySymbol(currency, options.symbol);
  if (options.symbolFirst !== false) {
    const joiner = sign !== '' && sym !== '' ? SIGN_JOINER : '';
    return `${sign}${joiner}${sym}${body} ${currency.code}`;
  }
  const symPart = sym === '' ? '' : ` ${sym}`;
  return `${sign}${body}${symPart} ${currency.code}`;
}
