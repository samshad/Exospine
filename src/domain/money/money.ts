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

export type MoneyError = 'not-whole' | 'negative' | 'too-large' | 'currency-mismatch';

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

export function sameCurrency(
  a: { currency: CurrencyCode },
  b: { currency: CurrencyCode },
): boolean {
  return a.currency === b.currency;
}

/** Adds two amounts of the same currency; nothing is ever converted. */
export function addMoney(a: Money, b: Money): Result<Money, MoneyError> {
  if (!sameCurrency(a, b)) return err('currency-mismatch');
  const sum = BigInt(a.amount) + BigInt(b.amount);
  if (sum > BigInt(MAX_MINOR_UNITS)) return err('too-large');
  return money(Number(sum), a.currency);
}

/** Takes `b` from `a` in the same currency; a result below zero is refused. */
export function subtractMoney(a: Money, b: Money): Result<Money, MoneyError> {
  if (!sameCurrency(a, b)) return err('currency-mismatch');
  return money(a.amount - b.amount, a.currency);
}

/** Orders two amounts of the same currency; different currencies never compare. */
export function compareMoney(a: Money, b: Money): Result<-1 | 0 | 1, 'currency-mismatch'> {
  if (!sameCurrency(a, b)) return err('currency-mismatch');
  if (a.amount === b.amount) return ok(0);
  return ok(a.amount < b.amount ? -1 : 1);
}

/** Inflow counts as plus, outflow as minus. */
export function signedAmount(m: Money, direction: Direction): MoneyTotal {
  return { amount: direction === 'inflow' ? m.amount : 0 - m.amount, currency: m.currency };
}
