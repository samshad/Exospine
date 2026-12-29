import type { Direction } from '../entries/entry-facts';
import { formatAmount, parseAmount } from '../money/amount-text';
import { parseCurrencyCode, type CurrencyCode } from '../money/currency-code';
import { type CurrencyInfo, type CurrencyRegistry, ISO_REGISTRY } from '../money/currency-registry';
import { MAX_MINOR_UNITS, type MinorUnits } from '../money/money';
import { withoutSignJoiner } from '../money/sign-joiner';
import { err, ok, type Result } from '../result';
import { cutDirectionMark, readSign, stripSigns } from './csv-amount-signs';
import {
  CURRENCY_SYMBOLS,
  DOLLAR_CURRENCIES,
  KRONE_CURRENCIES,
  YEN_CURRENCIES,
} from './csv-currency-symbols';
import {
  normalizeNumberString,
  normalizeWholeNumberString,
  readMappedNumber,
} from './csv-number-text';

export interface ParseCsvAmountOptions {
  readonly currency?: CurrencyCode | null;
  readonly defaultCurrency?: CurrencyCode | null;
  readonly decimalComma?: boolean;
  readonly registry?: CurrencyRegistry;
  /** The text comes from a bank or other mapped file, not from an Exospine one. */
  readonly mapped?: boolean;
}

export interface ParsedCsvAmount {
  readonly amount: MinorUnits;
  readonly isNegative: boolean;
  readonly currency: CurrencyCode | null;
}

/** An imported amount as far as it can be read: it has no Minor Units until its currency is known. */
export interface ReadCsvAmount {
  readonly amount: MinorUnits | null;
  readonly isZero: boolean;
  readonly isNegative: boolean;
  readonly currency: CurrencyCode | null;
  /** The direction that the text's own CR or DR says; a bank file only. */
  readonly markedDirection?: Direction;
}

interface CurrencyToken {
  readonly numericPart: string;
  readonly detectedCode: string | null;
  /** The refusal of a bare symbol that no currency has decided yet. */
  readonly unclear: string | null;
}

/** A sign that several currencies share: where it stands, the currencies, the one named as example. */
const BARE_SYMBOLS = [
  { at: [/^\$/, /\$$/], family: DOLLAR_CURRENCIES, example: 'USD', bankOnly: false },
  { at: [/^¥/, /¥$/], family: YEN_CURRENCIES, example: 'JPY', bankOnly: false },
  {
    at: [/^kr\.?(?![A-Za-z])/i, /(?<![A-Za-z])kr\.?$/i],
    family: KRONE_CURRENCIES,
    example: 'SEK',
    bankOnly: true,
  },
];

/** A currency code before or after the number. A bank may leave out the space between them. */
const CODES = {
  spaced: { lead: /^([A-Za-z]{3})\s+(.+)$/, trail: /^(.+?)\s+([A-Za-z]{3})$/ },
  bank: {
    lead: /^([A-Za-z]{3})(?![A-Za-z])\s*(.+)$/,
    trail: /^(.+?)(?<![A-Za-z])\s*([A-Za-z]{3})$/,
  },
};

const MAX_MAJOR_UNITS = 1_000_000_000_000n;

/** The refusal of an imported amount that cannot be read. */
export const UNPARSED_AMOUNT_TEXT = 'Unable to parse amount';

/** Formats Minor Units as signed dot-decimal with exact currency exponent and no grouping or symbol. */
export function formatCsvAmount(
  amount: MinorUnits | number,
  currency: CurrencyInfo,
  direction?: Direction,
): string {
  const num = Number(amount);
  const signed = direction === 'outflow' && num > 0 ? -num : num;
  return formatAmount(signed, currency, { decimal: '.', thousands: '' });
}

function extractCurrencyToken(
  body: string,
  defaultCurrency: CurrencyCode | null,
  columnCurrency: CurrencyCode | null,
  rawOriginal: string,
  mapped: boolean,
): Result<CurrencyToken, string> {
  const s = body.trim();
  const found = (numericPart: string, detectedCode: string | null, unclear: string | null = null) =>
    ok({ numericPart: numericPart.trim(), detectedCode, unclear });

  for (const [sym, code] of CURRENCY_SYMBOLS) {
    if (s.startsWith(sym)) return found(s.slice(sym.length), code);
    if (s.endsWith(sym)) return found(s.slice(0, -sym.length), code);
  }

  for (const { at, family, example, bankOnly } of BARE_SYMBOLS) {
    const sym = bankOnly && !mapped ? undefined : at.find((place) => place.test(s));
    if (!sym) continue;
    const numericPart = s.replace(sym, '');
    if (defaultCurrency && family.has(defaultCurrency)) return found(numericPart, defaultCurrency);
    const unclear = `Unclear currency in amount: ${rawOriginal}. Write its code, such as ${example}.`;
    return defaultCurrency || columnCurrency ? err(unclear) : found(numericPart, null, unclear);
  }

  const codes = mapped ? CODES.bank : CODES.spaced;
  const leadCode = codes.lead.exec(s);
  if (leadCode) return found(leadCode[2] ?? '', leadCode[1] ?? null);

  const trailCode = codes.trail.exec(s);
  if (trailCode) return found(trailCode[1] ?? '', trailCode[2] ?? null);

  return found(s, null);
}

function readAmountText(
  raw: string,
  options: ParseCsvAmountOptions,
): Result<{ readonly read: ReadCsvAmount; readonly unclear: string | null }, string> {
  const trimmed = withoutSignJoiner(raw).trim();
  if (trimmed === '') return err(UNPARSED_AMOUNT_TEXT);

  const mapped = options.mapped ?? false;
  const { body, marked } = mapped ? cutDirectionMark(trimmed) : { body: trimmed, marked: null };
  const stripped = stripSigns(body, mapped);
  if (!stripped) return err(UNPARSED_AMOUNT_TEXT);

  const registry = options.registry ?? ISO_REGISTRY;
  const defaultCurrency = options.defaultCurrency ?? null;
  const columnCurrency = options.currency ?? null;
  const extracted = extractCurrencyToken(
    stripped.body,
    defaultCurrency,
    columnCurrency,
    trimmed,
    mapped,
  );
  if (!extracted.ok) return extracted;

  const { detectedCode, unclear } = extracted.value;
  // A bank may write the sign or the brackets inside its currency: "$-20.00", "$(20.00)".
  const inner = mapped ? stripSigns(extracted.value.numericPart, true) : null;
  if (mapped && !inner) return err(UNPARSED_AMOUNT_TEXT);
  const sign = readSign(stripped, inner, marked);
  if (!sign) return err(UNPARSED_AMOUNT_TEXT);
  const numericPart = inner?.body ?? extracted.value.numericPart;
  let resolvedCode: CurrencyCode | null = columnCurrency;

  if (detectedCode !== null) {
    const parsedCode = parseCurrencyCode(detectedCode);
    if (!parsedCode.ok) return err(`Unknown currency: ${detectedCode}`);
    if (resolvedCode && resolvedCode !== parsedCode.value) return err(UNPARSED_AMOUNT_TEXT);
    resolvedCode = parsedCode.value;
  } else {
    resolvedCode ??= defaultCurrency;
  }

  let currencyInfo: CurrencyInfo | null = null;
  if (resolvedCode) {
    const found = registry.find(resolvedCode);
    if (!found.ok) return err(`Unknown currency: ${resolvedCode}`);
    currencyInfo = found.value;
  }

  // With no currency yet this reads loosely; the second reading applies the whole-number rule.
  const decimalComma = options.decimalComma ?? false;
  let normalized: string | null;
  if (!mapped) normalized = normalizeNumberString(numericPart, decimalComma);
  else if (currencyInfo?.exponent === 0) normalized = normalizeWholeNumberString(numericPart);
  else normalized = readMappedNumber(numericPart, decimalComma, currencyInfo?.exponent ?? null);
  if (!normalized) return err(UNPARSED_AMOUNT_TEXT);

  const [wholeStr = '0', fracStr = ''] = normalized.split('.');
  const majorBig = BigInt(wholeStr);
  if (majorBig > MAX_MAJOR_UNITS || (majorBig === MAX_MAJOR_UNITS && /[1-9]/.test(fracStr))) {
    return err('Amount is too large');
  }

  const read = {
    isZero: majorBig === 0n && !/[1-9]/.test(fracStr),
    isNegative: sign.isNegative,
    currency: resolvedCode,
    ...(marked ? { markedDirection: marked } : {}),
  };
  if (!currencyInfo) return ok({ read: { ...read, amount: null }, unclear });

  const parsed = parseAmount(normalized, currencyInfo, { decimal: '.', thousands: '' });
  if (!parsed.ok) {
    if (parsed.error === 'too-large') return err('Amount is too large');
    return err(UNPARSED_AMOUNT_TEXT);
  }

  if (parsed.value > MAX_MINOR_UNITS) return err('Amount is too large');

  return ok({ read: { ...read, amount: parsed.value }, unclear });
}

/** Reads an imported amount with strict ISO 4217 validation and 1e12 major / 2^53-1 minor caps. */
export function readCsvAmount(
  raw: string,
  options: ParseCsvAmountOptions = {},
): Result<ReadCsvAmount, string> {
  const res = readAmountText(raw, options);
  return res.ok ? ok(res.value.read) : res;
}

/** As readCsvAmount, but an amount whose currency is unknown is refused. */
export function parseCsvAmount(
  raw: string,
  options: ParseCsvAmountOptions = {},
): Result<ParsedCsvAmount, string> {
  const res = readAmountText(raw, options);
  if (!res.ok) return res;
  const { amount, isNegative, currency } = res.value.read;
  if (amount === null) return err(res.value.unclear ?? UNPARSED_AMOUNT_TEXT);
  return ok({ amount, isNegative, currency });
}
