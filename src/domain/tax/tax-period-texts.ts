/** The words of a Tax Period's net tax and status. */
import { isTooLarge, negateTotal, type TotalAmount } from '../money/total-amount';
import type { TaxPeriodStatus } from './tax-period-status';
import { netTaxWord } from './tax-period-totals';

/** The amount beside `netTaxWord`: the word says which way it goes, so "To get back" has no minus sign. */
export const netAmountText = (
  netTax: TotalAmount,
  format: (amount: TotalAmount) => string,
): string => format(!isTooLarge(netTax) && netTax < 0 ? negateTotal(netTax) : netTax);

/** The word with its amount, or alone for zero. A net that is too large has no word. */
export const netTaxText = (netTax: number, format: (amount: TotalAmount) => string): string => {
  const word = netTaxWord(netTax);
  return netTax === 0 ? word : `${word} ${netAmountText(netTax, format)}`;
};

const PERIOD_STATUS_TEXTS: Record<TaxPeriodStatus, string | null> = {
  filed: 'Filed',
  'partly-filed': 'Partly filed',
  none: null,
};
export const periodStatusText = (status: TaxPeriodStatus): string | null =>
  PERIOD_STATUS_TEXTS[status];

export const currenciesText = (count: number): string => `${String(count)} currencies`;
