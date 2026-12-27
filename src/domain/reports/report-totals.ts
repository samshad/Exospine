import { currencySums, type TotalsGroup } from '../entries/filter-totals';
import { compareCurrencyCodes, type CurrencyCode } from '../money/currency-code';
import {
  anyTooLarge,
  TOO_LARGE,
  totalFromBigInt,
  totalFromSum,
  type RunningSum,
  type TotalAmount,
} from '../money/total-amount';

/** One currency's report figures: Income, Expense and Net, and the tax on each Side. */
export interface ReportTotals {
  readonly currency: CurrencyCode;
  readonly income: TotalAmount;
  readonly expense: TotalAmount;
  readonly net: TotalAmount;
  readonly taxCollected: TotalAmount;
  readonly taxPaid: TotalAmount;
  readonly netTax: TotalAmount;
}

/** The six figures of a currency in the order every table and file lists them; `tax` marks the three that show only while Tax is on. */
export const TOTAL_LINES = [
  { line: 'income', field: 'income', tax: false },
  { line: 'expense', field: 'expense', tax: false },
  { line: 'net', field: 'net', tax: false },
  { line: 'tax-collected', field: 'taxCollected', tax: true },
  { line: 'tax-paid', field: 'taxPaid', tax: true },
  { line: 'net-tax', field: 'netTax', tax: true },
] as const;

export type TotalLine = (typeof TOTAL_LINES)[number];

/** All six figures of one currency at zero. */
export const zeroTotals = (currency: CurrencyCode): ReportTotals => ({
  currency,
  income: 0,
  expense: 0,
  net: 0,
  taxCollected: 0,
  taxPaid: 0,
  netTax: 0,
});

/** `a - b`, too large when either part is. */
const difference = (a: RunningSum, b: RunningSum): TotalAmount =>
  a === TOO_LARGE || b === TOO_LARGE ? TOO_LARGE : totalFromBigInt(a - b);

/** The net tax: tax collected minus tax paid. */
export const netTaxOf = (collected: RunningSum, paid: RunningSum): TotalAmount =>
  difference(collected, paid);

/**
 * Totals per currency, A to Z as Summary: a Refund lowers its own Side's amount and tax, tax
 * collected is the Income side's tax and tax paid the Expense side's. Corrections are dropped.
 */
export function reportTotals(groups: readonly TotalsGroup[]): ReportTotals[] {
  return [...currencySums(groups)]
    .sort(([a], [b]) => compareCurrencyCodes(a, b))
    .map(([currency, sum]) => ({
      currency,
      income: totalFromSum(sum.income),
      expense: totalFromSum(sum.expense),
      net: difference(sum.income, sum.expense),
      taxCollected: totalFromSum(sum.incomeTax),
      taxPaid: totalFromSum(sum.expenseTax),
      netTax: netTaxOf(sum.incomeTax, sum.expenseTax),
    }));
}

/** True when any figure of any currency is too large to show. */
export const reportTotalsTooLarge = (totals: readonly ReportTotals[]): boolean =>
  anyTooLarge(totals.flatMap((t) => TOTAL_LINES.map((l) => t[l.field])));
