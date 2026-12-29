import type { Direction } from '../entries/entry-facts';
import { err, ok, type Result } from '../result';
import type { CurrencyCode } from './currency-code';

/** A whole, unsigned number of the currency's smallest unit (0 to 2^53 - 1). */
export type MinorUnits = number & { readonly __brand: 'MinorUnits' };

export const MAX_MINOR_UNITS = Number.MAX_SAFE_INTEGER;

export interface Money {
  readonly amount: MinorUnits;
  readonly currency: CurrencyCode;
}

/** A signed amount in one currency, used for totals (inflow +, outflow -). */
export interface MoneyTotal {
  readonly amount: number;
  readonly currency: CurrencyCode;
}

export type MoneyError = 'not-whole' | 'negative' | 'too-large';

export function minorUnits(n: number): Result<MinorUnits, MoneyError> {
  if (!Number.isInteger(n)) return err('not-whole');
  if (n < 0) return err('negative');
  if (n > MAX_MINOR_UNITS) return err('too-large');
  return ok((n === 0 ? 0 : n) as MinorUnits);
}

/** `units` whole units of a currency with `exponent` decimals, as Minor Units (10 at exponent 2 is 1000). */
export function wholeUnitsToMinor(units: number, exponent: number): number {
  return units * 10 ** exponent;
}

export function money(n: number, currency: CurrencyCode): Result<Money, MoneyError> {
  const amount = minorUnits(n);
  if (!amount.ok) return amount;
  return ok({ amount: amount.value, currency });
}

/** Inflow counts as plus, outflow as minus. */
export function signedAmount(m: Money, direction: Direction): MoneyTotal {
  return { amount: direction === 'inflow' ? m.amount : 0 - m.amount, currency: m.currency };
}
