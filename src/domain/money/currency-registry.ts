import { err, ok, type Result } from '../result';
import { compareCurrencyCodes, parseCurrencyCode, type CurrencyCode } from './currency-code';
import { ISO_CURRENCIES } from './iso-currencies';

export interface CurrencyInfo {
  readonly code: CurrencyCode;
  readonly name: string;
  readonly symbol?: string;
  readonly exponent: number;
  readonly isCustom: boolean;
}

export interface CustomCurrency {
  readonly code: string;
  readonly name: string;
  readonly symbol: string;
  readonly exponent: number;
}

export type CurrencyError =
  'unknown-currency' | 'invalid-currency-code' | 'invalid-exponent' | 'duplicate-code';

export interface CurrencyRegistry {
  find(code: CurrencyCode): Result<CurrencyInfo, 'unknown-currency'>;
  /** ISO currencies first (A to Z), then custom ones (A to Z). */
  all(): readonly CurrencyInfo[];
  /** Matches code or name, case-insensitive; empty text returns everything. */
  search(text: string): readonly CurrencyInfo[];
}

const byCode = (a: CurrencyInfo, b: CurrencyInfo): number => compareCurrencyCodes(a.code, b.code);

const isoInfos: readonly CurrencyInfo[] = ISO_CURRENCIES.map((c) => ({
  code: c.code,
  name: c.name,
  exponent: c.exponent,
  isCustom: false,
})).sort(byCode);

const isoByCode = new Map<CurrencyCode, CurrencyInfo>(isoInfos.map((i) => [i.code, i]));

/** Info for a built-in (ISO) code; an unknown code reads with two decimals rather than failing. */
export function currencyInfoFor(code: CurrencyCode): CurrencyInfo {
  return isoByCode.get(code) ?? { code, name: code, exponent: 2, isCustom: false };
}

type ParsedCustom = CustomCurrency & { readonly code: CurrencyCode };

/** Checks one row by itself: its code and its decimals. */
function parseCustomFields(input: CustomCurrency): Result<ParsedCustom, CurrencyError> {
  const code = parseCurrencyCode(input.code);
  if (!code.ok) return err('invalid-currency-code');
  if (!Number.isInteger(input.exponent) || input.exponent < 0 || input.exponent > 8) {
    return err('invalid-exponent');
  }
  return ok({
    code: code.value,
    name: input.name.trim(),
    symbol: input.symbol.trim(),
    exponent: input.exponent,
  });
}

function parseCustomEntry(
  input: CustomCurrency,
  knownCodes: ReadonlySet<CurrencyCode>,
): Result<ParsedCustom, CurrencyError> {
  const parsed = parseCustomFields(input);
  if (parsed.ok && knownCodes.has(parsed.value.code)) return err('duplicate-code');
  return parsed;
}

const customInfo = ({ code, name, symbol, exponent }: ParsedCustom): CurrencyInfo => ({
  code,
  name,
  ...(symbol !== '' ? { symbol } : {}),
  exponent,
  isCustom: true,
});

/** Validates a Custom Currency against code format, exponent range, and ISO + existing custom codes. */
export function validateCustomCurrency(
  input: CustomCurrency,
  existingCustom: readonly CustomCurrency[] = [],
): Result<ParsedCustom, CurrencyError> {
  const knownCodes = new Set<CurrencyCode>(isoByCode.keys());
  for (const existing of existingCustom) {
    const parsed = parseCurrencyCode(existing.code);
    if (parsed.ok) knownCodes.add(parsed.value);
  }
  return parseCustomEntry(input, knownCodes);
}

function registryOf(
  known: ReadonlyMap<CurrencyCode, CurrencyInfo>,
  everything: readonly CurrencyInfo[],
): CurrencyRegistry {
  return {
    find(code) {
      const info = known.get(code);
      return info ? ok(info) : err('unknown-currency');
    },
    all: () => everything,
    search(text) {
      const needle = text.trim().toLowerCase();
      if (needle === '') return everything;
      return everything.filter(
        (i) => i.code.toLowerCase().includes(needle) || i.name.toLowerCase().includes(needle),
      );
    },
  };
}

/** ISO plus `custom`, one of each code: a custom one stands in for a built-in one of its code. */
function registryWith(custom: ReadonlyMap<CurrencyCode, CurrencyInfo>): CurrencyRegistry {
  const known = new Map([...isoByCode, ...custom]);
  const builtIn = isoInfos.filter((i) => !custom.has(i.code));
  return registryOf(known, [...builtIn, ...[...custom.values()].sort(byCode)]);
}

/** Builds the lookup of every ISO currency plus the user's Custom Currencies; any bad row fails. */
export function buildCurrencyRegistry(
  custom: readonly CustomCurrency[] = [],
): Result<CurrencyRegistry, CurrencyError> {
  const knownCodes = new Set<CurrencyCode>(isoByCode.keys());
  const own = new Map<CurrencyCode, CurrencyInfo>();
  for (const c of custom) {
    const parsed = parseCustomEntry(c, knownCodes);
    if (!parsed.ok) return parsed;
    knownCodes.add(parsed.value.code);
    own.set(parsed.value.code, customInfo(parsed.value));
  }
  return ok(registryWith(own));
}

/** The registry of built-in (ISO) currencies only, built once. */
export const ISO_REGISTRY: CurrencyRegistry = registryOf(isoByCode, isoInfos);

/**
 * The registry of ISO plus the stored Custom Currencies, never failing (ADR 0051). A bad row is
 * left out alone; of two rows with one code the first wins; a row whose code is built in replaces
 * the built-in one, so that its stored amounts keep their decimals.
 */
export function registryWithFallback(custom: readonly CustomCurrency[]): CurrencyRegistry {
  const own = new Map<CurrencyCode, CurrencyInfo>();
  for (const c of custom) {
    const parsed = parseCustomFields(c);
    if (parsed.ok && !own.has(parsed.value.code)) {
      own.set(parsed.value.code, customInfo(parsed.value));
    }
  }
  return registryWith(own);
}

/** A lookup into the registry; a code it lacks reads as a built-in one via `currencyInfoFor` (two decimals). */
export function currencyLookup(registry: CurrencyRegistry): (code: CurrencyCode) => CurrencyInfo {
  return (code) => {
    const found = registry.find(code);
    return found.ok ? found.value : currencyInfoFor(code);
  };
}

/** Alias of `buildCurrencyRegistry` kept for existing callers. */
export const createCurrencyRegistry = buildCurrencyRegistry;
