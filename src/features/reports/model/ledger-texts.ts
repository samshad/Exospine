import { type AmountBasis, formatMonthYear, type CivilDate } from '@/domain';
import { ACCOUNT_TEXT, DAY_COLUMN_TEXT } from '@/shared/lib/common-texts';

import { FILTERS_TEXT, TAX_COLLECTED_TEXT, TAX_PAID_TEXT } from './custom-report-texts';
import { PRE_TAX_TEXT } from './tax-report-texts';

/** The Monthly Ledger's words (docs/srs/03 §2.6.2; plan §5 and owner decision D8). */
export const LEDGER_KICKER_TEXT = 'Monthly Journal';
export const LEDGER_TITLE_TEXT = 'Monthly Notebook Ledger';
/** The column head of the full amount, and its word on a card. */
export const LEDGER_TOTAL_TEXT = 'Total';
/** The four column heads, left to right. */
export function ledgerColumns(): readonly [string, string, string, string] {
  return [DAY_COLUMN_TEXT, 'Description', ACCOUNT_TEXT, LEDGER_TOTAL_TEXT];
}
/** The three heads that stand before Total while Tax is on. */
export function ledgerTaxColumns(): readonly [string, string, string] {
  return [PRE_TAX_TEXT, TAX_PAID_TEXT, TAX_COLLECTED_TEXT];
}
/** The switch between the full totals and the totals before tax (story 152). */
export const AMOUNT_BASIS_TEXT = 'Amount basis';
export function amountBasisOptions(): readonly { value: AmountBasis; label: string }[] {
  return [
    { value: 'full', label: 'Full Total' },
    { value: 'pre-tax', label: PRE_TAX_TEXT },
  ];
}
export const LEDGER_EMPTY_HINT_TEXT =
  'Switch months, broaden book filters, or add an entry to populate the notebook journal.';
export const LEDGER_ERROR_TITLE_TEXT = 'Ledger unavailable';
export const LEDGER_ERROR_TEXT = 'The monthly ledger could not be loaded.';

/**
 * "[Month Year] Monthly Spending List (N entries)"; "(1 entry)" for one. With Tax on (`basis` given) it
 * says ", with tax" or ", before tax".
 */
export function ledgerHeading(month: CivilDate, count: number, basis: AmountBasis | null): string {
  const tail = basis === null ? '' : basis === 'full' ? ', with tax' : ', before tax';
  return `${formatMonthYear(month)} Monthly Spending List (${String(count)} ${count === 1 ? 'entry' : 'entries'}${tail})`;
}

/** "[Account] · [Month Year]", the one-Account ledger's subtitle; the month alone when the Account is unknown. */
export function ledgerSubtitle(accountName: string | null, month: CivilDate): string {
  const label = formatMonthYear(month);
  return accountName === null ? label : `${accountName} · ${label}`;
}

/** "No entries in [Month Year]". */
export function ledgerEmptyTitle(month: CivilDate): string {
  return `No entries in ${formatMonthYear(month)}`;
}

/** "Filters", or "Filters (N)" while N panel filters are on. */
export function filtersLabel(count: number): string {
  return count > 0 ? `Filters (${String(count)})` : FILTERS_TEXT;
}
