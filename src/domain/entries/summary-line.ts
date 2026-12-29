import type { CurrencyCode } from '../money/currency-code';
import { anyTooLarge, type TotalAmount } from '../money/total-amount';
import { EXPENSE_TEXT, INCOME_TEXT, NET_TEXT } from './entry-kind-texts';
import type { CurrencyTotals } from './filter-totals';

/** One labelled figure of a summary line. */
export interface SummaryPart {
  label: string;
  /** Minor Units. Only Net is signed; Expense and Corrections out show as plain amounts (D19). */
  value: TotalAmount;
  /** Net shows "+" when positive, as day nets do. */
  plusSign: boolean;
  /** Money going out: shown in the plain text colour, never the Inflow colour. */
  spending: boolean;
}

/** One currency's summary: its figures, joined with " · " by the View, and its corrections. */
export interface SummaryRow {
  currency: CurrencyCode;
  parts: SummaryPart[];
  /** "Corrections in [x] · out [y]", shown under this currency's line; null without corrections. */
  corrections: SummaryPart[] | null;
  /** "Tax payments [x] · Tax refunds [y]", each only with such a row; null without either. */
  tax: SummaryPart[] | null;
}

function taxParts({ taxPayments, taxRefunds }: CurrencyTotals): SummaryPart[] | null {
  const parts: SummaryPart[] = [];
  if (taxPayments !== undefined)
    parts.push({ label: 'Tax payments', value: taxPayments, plusSign: false, spending: true });
  if (taxRefunds !== undefined)
    parts.push({ label: 'Tax refunds', value: taxRefunds, plusSign: false, spending: false });
  return parts.length === 0 ? null : parts;
}

/**
 * Per currency: "Income [x] · Expense [y] · Net [z]", then "Corrections in [x] · out [y]" when the
 * matches hold a Balance Correction (D2, Q19), then the tax payments and refunds. Neither joins
 * Income or Expense; a currency with only tax rows has no first line.
 */
export function summaryRows(totals: readonly CurrencyTotals[]): SummaryRow[] {
  return totals.map((total) => ({
    currency: total.currency,
    parts: total.taxOnly
      ? []
      : [
          { label: INCOME_TEXT, value: total.income, plusSign: false, spending: false },
          { label: EXPENSE_TEXT, value: total.expense, plusSign: false, spending: true },
          { label: NET_TEXT, value: total.net, plusSign: true, spending: false },
        ],
    corrections:
      total.correctionsIn === null || total.correctionsOut === null
        ? null
        : [
            {
              label: 'Corrections in',
              value: total.correctionsIn,
              plusSign: false,
              spending: false,
            },
            { label: 'out', value: total.correctionsOut, plusSign: false, spending: true },
          ],
    tax: taxParts(total),
  }));
}

/** True when a figure on the summary line is too large. */
export function summaryTooLarge(rows: readonly SummaryRow[]): boolean {
  return anyTooLarge(
    rows.flatMap((row) =>
      [...row.parts, ...(row.corrections ?? []), ...(row.tax ?? [])].map((part) => part.value),
    ),
  );
}
