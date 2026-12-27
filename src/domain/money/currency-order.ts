import type { Account } from '../accounts/account';
import type { CurrencyCode } from './currency-code';
import type { CurrencyInfo } from './currency-registry';

/**
 * The order of every currency picker: the Main Currency first, then the currencies of the user's
 * Accounts (Custom included) A to Z with no repeats, then the rest in the order given (ISO A to Z,
 * then Custom A to Z). Only currencies in `all` are returned; `main` may be absent.
 */
export function orderCurrencies(
  all: readonly CurrencyInfo[],
  accountCurrencies: readonly CurrencyCode[],
  main: CurrencyCode | null | undefined,
): CurrencyInfo[] {
  const used = new Set<string>(accountCurrencies);
  const first = all.filter((info) => info.code === main);
  const usedNext = all
    .filter((info) => used.has(info.code) && info.code !== main)
    .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  const firstCodes = new Set<string>([...first, ...usedNext].map((info) => info.code));
  return [...first, ...usedNext, ...all.filter((info) => !firstCodes.has(info.code))];
}

/** Rows with a `currency`, Main Currency first, then A to Z. A new array; `main` may be absent. */
export function mainCurrencyFirst<T extends { readonly currency: CurrencyCode }>(
  rows: readonly T[],
  main: CurrencyCode | null | undefined,
): T[] {
  const rank = (row: T) => (row.currency === main ? 0 : 1);
  return [...rows].sort(
    (a, b) => rank(a) - rank(b) || (a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0),
  );
}

/**
 * The currencies to pick from: those of open Accounts, the Main Currency and the current one, in
 * the Entry editor's order (Main Currency first, then the Accounts' currencies A to Z). A code the
 * registry no longer knows still shows, last.
 */
export function currencyChoices(
  all: readonly CurrencyInfo[],
  accounts: readonly Account[],
  main: CurrencyCode | null,
  current: CurrencyCode | null,
): CurrencyCode[] {
  const open = accounts.filter((a) => !a.isClosed).map((a) => a.currency);
  const wanted = new Set<CurrencyCode>(open);
  if (main !== null) wanted.add(main);
  if (current !== null) wanted.add(current);
  const known = orderCurrencies(
    all.filter((info) => wanted.has(info.code)),
    open,
    main,
  ).map((info) => info.code);
  const unknown = [...wanted].filter((code) => !known.includes(code)).toSorted();
  return [...known, ...unknown];
}
