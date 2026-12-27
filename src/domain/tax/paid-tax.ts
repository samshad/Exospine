import { NO_TAX_FIELDS, type Entry } from '../entries/entry';
import type { MinorUnits } from '../money/money';
import { inclusiveTax } from './inclusive-tax';

/**
 * The tax of `row` once it is paid with `amount`, not the amount it holds (02 §4.9.6, ADR 0039):
 * the columns that change, none when the row's tax still fits. At its own amount the row's tax is
 * taken as it is, so a tax set in the form is saved as shown.
 */
export function taxAtPaidAmount(row: Entry, amount: MinorUnits): Partial<Entry> {
  if (amount === row.amount || row.taxAmount === null) return {};
  // A tax with no rate can only be a typed one.
  if ((row.taxIsManual || row.taxRate === null) && row.taxAmount <= amount) return {};
  if (row.taxRate === null) return NO_TAX_FIELDS;
  return { taxAmount: inclusiveTax(amount, row.taxRate), taxIsManual: false };
}
