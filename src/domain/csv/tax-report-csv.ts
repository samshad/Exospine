import { HOME_BOOK_ID } from '../books/book';
import type { Period } from '../dates/period';
import type { CurrencyCode } from '../money/currency-code';
import type { CurrencyInfo } from '../money/currency-registry';
import type { TaxPeriodBlock } from '../tax/tax-period-totals';
import { encodePeriodCsv } from './summary-csv';

export const TAX_REPORT_CSV_HEADERS: readonly string[] = [
  'period_from',
  'period_to',
  'currency',
  'taxed_income',
  'non_taxed_income',
  'total_income',
  'expenses_pre_tax',
  'total_expenses',
  'tax_collected',
  'tax_paid',
  'net_tax',
  'home_tax_collected',
  'home_tax_paid',
];

/**
 * Whether Home was picked: the only Book row is Home's. All lists every active Business Book, with
 * or without Entries, and is offered only while there is one.
 */
const isHomeOnly = (block: TaxPeriodBlock): boolean =>
  block.books.length > 0 && block.books.every((b) => b.bookId === HOME_BOOK_ID);

/**
 * The Tax Report's "Figures" file: one row per currency. The Home cells are empty while Home is not
 * in view. With Home picked the figures are Home's, and its tax is in the Home columns only.
 */
export function encodeTaxReportCsv(
  blocks: readonly TaxPeriodBlock[],
  period: Period,
  info: (code: CurrencyCode) => CurrencyInfo,
): string {
  return encodePeriodCsv(TAX_REPORT_CSV_HEADERS, blocks, period, info, (block) => {
    const { figures, home } = block;
    const filed = isHomeOnly(block) ? null : figures;
    return [
      figures.taxedIncome,
      figures.nonTaxedIncome,
      figures.totalIncome,
      figures.expensesPreTax,
      figures.totalExpenses,
      filed?.taxCollected ?? null,
      filed?.taxPaid ?? null,
      filed?.netTax ?? null,
      home?.taxCollected ?? null,
      home?.taxPaid ?? null,
    ];
  });
}
