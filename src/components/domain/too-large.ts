import {
  type CurrencyInfo,
  formatMoneyDisplay,
  type FormatMoneyOptions,
  type FormattingSettings,
  formatShortMoney,
  isTooLarge,
  type TotalAmount,
} from '@/domain';

/** What a too-large total reads as (#23). */
export const TOO_LARGE_TEXT = 'Too large to show';

/** The one notice when any total on a screen is too large (#23). */
export const TOO_LARGE_NOTICE_TEXT =
  'A total is too large to show. An amount may have been typed by mistake.';

/** The link of the notice: Entries sorted by Largest amount. */
export const SHOW_LARGEST_LABEL = 'Show largest amounts';

/** A total as text: the formatted amount, or "Too large to show". The one formatter for totals. */
export function totalAmountText(
  value: TotalAmount,
  currency: CurrencyInfo,
  options?: FormatMoneyOptions,
): string {
  return isTooLarge(value) ? TOO_LARGE_TEXT : formatMoneyDisplay(value, currency, options);
}

/** A chart's text in one currency: an amount (`signed` adds a plus) as `totalAmountText`, and a short y tick. */
export function chartText(currency: CurrencyInfo, settings: FormattingSettings) {
  return {
    amountText: (amount: TotalAmount, signed = false) =>
      totalAmountText(amount, currency, { settings, plusSign: signed }),
    shortText: (minor: number) => formatShortMoney(Math.round(minor), currency, settings),
  };
}
