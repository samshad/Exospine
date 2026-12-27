import { formatAmount, type NumberMarks } from './amount-text';
import type { CurrencyInfo } from './currency-registry';
import {
  DEFAULT_FORMATTING_SETTINGS,
  formatShortMoney,
  resolveNumberMarks,
  type FormattingSettings,
} from './formatting-settings';
import { assembleMoneyText } from './money-symbol';

export { currencySymbol } from './money-symbol';

export interface FormatMoneyOptions {
  readonly plusSign?: boolean | undefined;
  readonly settings?: FormattingSettings | undefined;
  readonly compact?: boolean | undefined;
  readonly symbol?: string | undefined;
}

export const groupThousands = (digits: string, separator: string): string =>
  separator === '' ? digits : digits.replace(/\B(?=(\d{3})+(?!\d))/g, separator);

/** A whole number grouped by the person's thousands mark: 1234 reads "1,234" with "," marks. */
export const formatCount = (n: number, marks: NumberMarks): string =>
  groupThousands(String(n), marks.thousands);

/**
 * Formats a signed Money amount with symbol, grouping, decimal mark and code.
 * The minus is U+2212. Zero has no sign.
 */
export function formatMoneyDisplay(
  signedMinor: number,
  currency: CurrencyInfo,
  options: FormatMoneyOptions = {},
): string {
  const settings = options.settings ?? DEFAULT_FORMATTING_SETTINGS;
  if (options.compact && settings.shortNumbers === 'compact') {
    return formatShortMoney(signedMinor, currency, settings, {
      plusSign: options.plusSign,
      symbol: options.symbol,
    });
  }
  const marks = resolveNumberMarks(settings);
  const [whole = '', fraction] = formatAmount(Math.abs(signedMinor), currency, marks).split(
    marks.decimal,
  );
  const grouped = groupThousands(whole, marks.thousands);
  const body = fraction === undefined ? grouped : `${grouped}${marks.decimal}${fraction}`;
  return assembleMoneyText(signedMinor, body, currency, {
    plusSign: options.plusSign,
    symbolFirst: settings.symbolFirst,
    symbol: options.symbol,
  });
}
