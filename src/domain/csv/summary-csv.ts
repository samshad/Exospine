import type { CivilDate } from '../dates/civil-date';
import type { Period } from '../dates/period';
import type { CategoryKind } from '../entries/entry-facts';
import type { CurrencyCode } from '../money/currency-code';
import type { CurrencyInfo } from '../money/currency-registry';
import { isTooLarge, TOO_LARGE, type TotalAmount } from '../money/total-amount';
import type { AccountYearMonth } from '../reports/account-year';
import type { BenchmarkRow } from '../reports/category-report';
import type { LookBack } from '../reports/rolling-average';
import type { SummaryBlock } from '../reports/summary-blocks';
import { formatCsvAmount } from './csv-amount';
import { serializeCsvRows } from './csv-rfc4180';

/** A total as a CSV cell: the `too-large` token, or the dot-decimal amount. */
export function csvTotal(amount: TotalAmount, currency: CurrencyInfo): string {
  return isTooLarge(amount) ? TOO_LARGE : formatCsvAmount(amount, currency);
}

/**
 * A file of one period, one row per currency: `period_from`, `period_to` (both empty for All time),
 * `currency`, then the block's figures, null as an empty cell.
 */
export function encodePeriodCsv<B extends { readonly currency: CurrencyCode }>(
  headers: readonly string[],
  blocks: readonly B[],
  period: Period,
  info: (code: CurrencyCode) => CurrencyInfo,
  figuresOf: (block: B) => readonly (TotalAmount | null)[],
): string {
  const rows = blocks.map((block) => {
    const currency = info(block.currency);
    const cells = figuresOf(block).map((amount) =>
      amount === null ? '' : csvTotal(amount, currency),
    );
    return [period.from ?? '', period.to ?? '', block.currency, ...cells];
  });
  return serializeCsvRows(headers, rows);
}

export const SUMMARY_CSV_HEADERS: readonly string[] = [
  'period_from',
  'period_to',
  'currency',
  'income',
  'expense',
  'net',
  'overdue_in',
  'overdue_out',
  'due_later_in',
  'due_later_out',
  'lent',
  'borrowed',
];

/**
 * The Summary file: one row per currency. Figures are positive except the signed `net`; Lent and
 * Borrowed are empty while hidden; All time leaves both dates empty. The mode switch never changes it.
 */
export function encodeSummaryCsv(
  blocks: readonly SummaryBlock[],
  period: Period,
  info: (code: CurrencyCode) => CurrencyInfo,
): string {
  return encodePeriodCsv(SUMMARY_CSV_HEADERS, blocks, period, info, (block) => [
    block.income,
    block.expense,
    block.net,
    block.overdueIn,
    block.overdueOut,
    block.dueLaterIn,
    block.dueLaterOut,
    block.lent,
    block.borrowed,
  ]);
}

/** A month (its first day) as a CSV cell: `2026-03`. */
const csvMonth = (month: CivilDate): string => month.slice(0, 7);

export const ACCOUNT_YEAR_CSV_HEADERS: readonly string[] = [
  'month',
  'currency',
  'closing_balance',
  'change',
];

/** The Account Year file: one row per shown month, closing balance and change both signed. */
export function encodeAccountYearCsv(
  months: readonly AccountYearMonth[],
  currency: CurrencyInfo,
): string {
  const rows = months.map((m) => [
    csvMonth(m.month),
    currency.code,
    csvTotal(m.closing, currency),
    csvTotal(m.change, currency),
  ]);
  return serializeCsvRows(ACCOUNT_YEAR_CSV_HEADERS, rows);
}

export const CATEGORY_CSV_HEADERS: readonly string[] = [
  'month',
  'kind',
  'currency',
  'category',
  'amount',
  'average',
  'look_back_months',
  'change_percent',
];

/**
 * The Category report file: every Benchmarks row (main Categories, zero rows too) in screen order.
 * `average` is empty without one; `change_percent` is a signed whole number, empty for new and none.
 */
export function encodeCategoryReportCsv(
  rows: readonly BenchmarkRow[],
  input: { month: CivilDate; kind: CategoryKind; lookBack: LookBack; currency: CurrencyInfo },
): string {
  const { month, kind, lookBack, currency } = input;
  const body = rows.map((row) => [
    csvMonth(month),
    kind,
    currency.code,
    row.category.name,
    csvTotal(row.current, currency),
    row.average === null ? '' : csvTotal(row.average, currency),
    String(lookBack),
    row.change.kind === 'percent' ? String(row.change.value) : '',
  ]);
  return serializeCsvRows(CATEGORY_CSV_HEADERS, body);
}
