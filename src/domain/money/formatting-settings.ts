import { err, ok, type Result } from '../result';
import { DEFAULT_MARKS, formatAmount, type NumberMarks } from './amount-text';
import type { CurrencyInfo } from './currency-registry';
import { assembleMoneyText } from './money-symbol';

export type ShortNumberStyle = 'none' | 'compact';
export type TimeFormat = 'system' | '12-hour' | '24-hour';
export type PercentPrecision = 0 | 1 | 2;
export type SeparatorError = 'empty-decimal' | 'same-separator' | 'invalid-separator';

export interface FormattingSettings {
  readonly customNumberFormat: boolean;
  readonly thousandsSeparator: string;
  readonly decimalSeparator: string;
  readonly symbolFirst: boolean;
  readonly shortNumbers: ShortNumberStyle;
  readonly percentPrecision: PercentPrecision;
  readonly timeFormat: TimeFormat;
  readonly firstDayOfWeek: number;
  /** The marks until the first format change; missing while the format never changed. */
  readonly olderTypedMarks?: NumberMarks | undefined;
}

export const DEFAULT_FORMATTING_SETTINGS: FormattingSettings = {
  customNumberFormat: false,
  thousandsSeparator: ',',
  decimalSeparator: '.',
  symbolFirst: true,
  shortNumbers: 'none',
  percentPrecision: 0,
  timeFormat: 'system',
  firstDayOfWeek: -1,
};

const FORBIDDEN_SEPARATOR = /^[0-9+\-\u2212*/]$/;

function isValidSeparatorChar(value: string, allowWhitespace: boolean): boolean {
  if (Array.from(value).length !== 1) return false;
  if (FORBIDDEN_SEPARATOR.test(value)) return false;
  return allowWhitespace || !/\s/.test(value);
}

/** Validates user-chosen thousands (may be empty) and decimal separators. */
export function validateCustomSeparators(
  thousands: string,
  decimal: string,
): Result<NumberMarks, SeparatorError> {
  if (decimal === '') return err('empty-decimal');
  if (!isValidSeparatorChar(decimal, false)) return err('invalid-separator');
  if (thousands !== '' && !isValidSeparatorChar(thousands, true)) return err('invalid-separator');
  if (thousands === decimal) return err('same-separator');
  return ok({ thousands, decimal });
}

/** Returns active NumberMarks from FormattingSettings, falling back to DEFAULT_MARKS. */
export function resolveNumberMarks(
  settings: Pick<
    FormattingSettings,
    'customNumberFormat' | 'thousandsSeparator' | 'decimalSeparator'
  >,
): NumberMarks {
  if (!settings.customNumberFormat) return DEFAULT_MARKS;
  const valid = validateCustomSeparators(settings.thousandsSeparator, settings.decimalSeparator);
  return valid.ok ? valid.value : DEFAULT_MARKS;
}

/** The marks a stored bound without marks of its own was typed in (ADR 0047). */
export const olderTypedMarksOf = (settings: FormattingSettings): NumberMarks =>
  settings.olderTypedMarks ?? resolveNumberMarks(settings);

type NumberFormat = Parameters<typeof resolveNumberMarks>[0];

/** The number format of three stored values, with the default for each that is missing or bad. */
export function numberFormatOf(stored: (key: keyof NumberFormat) => unknown): NumberFormat {
  const thousands = stored('thousandsSeparator');
  const decimal = stored('decimalSeparator');
  return {
    customNumberFormat: stored('customNumberFormat') === 'true',
    thousandsSeparator:
      typeof thousands === 'string' ? thousands : DEFAULT_FORMATTING_SETTINGS.thousandsSeparator,
    decimalSeparator:
      typeof decimal === 'string' && decimal !== ''
        ? decimal
        : DEFAULT_FORMATTING_SETTINGS.decimalSeparator,
  };
}

/**
 * The marks the `olderTypedMarks` row keeps. Each of its three values is a text, or null when
 * nothing was stored; any other value of the row reads as missing.
 */
export function parseOlderTypedMarks(value: string | undefined): NumberMarks | undefined {
  if (value === undefined) return undefined;
  try {
    const raw: unknown = JSON.parse(value);
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
    const stored = raw as Partial<Record<keyof NumberFormat, unknown>>;
    const values = [stored.customNumberFormat, stored.thousandsSeparator, stored.decimalSeparator];
    if (!values.every((kept) => kept === null || typeof kept === 'string')) return undefined;
    return resolveNumberMarks(numberFormatOf((key) => stored[key]));
  } catch {
    return undefined;
  }
}

/** Formats a percentage value (e.g. 25 -> "25%") with the given precision and decimal mark. */
export function formatPercent(
  percent: number,
  precision: PercentPrecision = 0,
  marks: NumberMarks = DEFAULT_MARKS,
): string {
  const fixed = Math.abs(percent).toFixed(precision);
  const isZero = /^0(?:\.0+)?$/.test(fixed);
  const sign = percent < 0 && !isZero ? '\u2212' : '';
  const body = precision > 0 ? fixed.replace('.', marks.decimal) : fixed;
  return `${sign}${body}%`;
}

const COMPACT_TIERS: readonly { readonly threshold: number; readonly suffix: string }[] = [
  { threshold: 1e12, suffix: 'T' },
  { threshold: 1e9, suffix: 'B' },
  { threshold: 1e6, suffix: 'M' },
  { threshold: 1e3, suffix: 'K' },
];

function compactBody(absMinor: number, currency: CurrencyInfo, marks: NumberMarks): string {
  const major = absMinor / 10 ** currency.exponent;
  if (major < 1000) return formatAmount(absMinor, currency, marks);
  for (let i = COMPACT_TIERS.length - 1; i >= 0; i--) {
    const tier = COMPACT_TIERS[i];
    if (tier === undefined) continue;
    const rounded = Math.round((major / tier.threshold) * 10) / 10;
    if (rounded >= 1000 && i > 0) continue;
    const text = Number.isInteger(rounded)
      ? String(rounded)
      : rounded.toFixed(1).replace('.', marks.decimal);
    return `${text}${tier.suffix}`;
  }
  return formatAmount(absMinor, currency, marks);
}

/** Formats a Money amount in compact KPI style (e.g. "$1.5K CAD", "−1,5K $ CAD"). */
export function formatShortMoney(
  signedMinor: number,
  currency: CurrencyInfo,
  settings: FormattingSettings = DEFAULT_FORMATTING_SETTINGS,
  options: { readonly plusSign?: boolean | undefined; readonly symbol?: string | undefined } = {},
): string {
  const marks = resolveNumberMarks(settings);
  const body = compactBody(Math.abs(signedMinor), currency, marks);
  return assembleMoneyText(signedMinor, body, currency, {
    plusSign: options.plusSign,
    symbolFirst: settings.symbolFirst,
    symbol: options.symbol,
  });
}
