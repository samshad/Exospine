import type { Account } from '../accounts/account';
import type { Attachment } from '../attachments';
import type { Book } from '../books/book';
import type { Category } from '../categories/category';
import type { Entry } from '../entries/entry';
import { compareEntriesForList } from '../entries/entry-order';
import { currencyLookup, type CurrencyRegistry, ISO_REGISTRY } from '../money/currency-registry';
import type { MinorUnits } from '../money/money';
import { formatTaxRate } from '../tax/tax-rate';
import { formatCsvAmount } from './csv-amount';
import { formatAttachmentsCell } from './csv-attachments';
import { CSV_V1_HEADERS } from './csv-columns';
import { formatCsvTime } from './csv-date';
import { goalIdWriter } from './csv-goal-link';
import { serializeCsvRows } from './csv-rfc4180';

export interface CsvExportRow {
  readonly entry: Entry;
  readonly account: Account | null;
  readonly category: Category | null;
  readonly subcategory: Category | null;
  readonly book: Book | null;
  /** The cost before tax of a row whose amount never counts (`taxReportCsvRows`); else unset. */
  readonly preTaxCost?: MinorUnits;
  /** The rows stored on this Entry itself. */
  readonly attachments?: readonly Attachment[];
}

function formatColour(colour: number | null | undefined): string {
  if (colour === null || colour === undefined) return '';
  return `0x${(colour >>> 0).toString(16).padStart(8, '0')}`;
}

/** Oldest first: the Entry list order (02 §4.4.14) read backwards. */
const compareRowsOldestFirst = (a: CsvExportRow, b: CsvExportRow): number =>
  compareEntriesForList(b.entry, a.entry);

function rowToCells(
  row: CsvExportRow,
  registry: CurrencyRegistry,
  goalIdOf: (entry: Entry) => string,
): string[] {
  const currencyOf = currencyLookup(registry);
  const { entry, account, category, subcategory, book } = row;
  const currency = currencyOf(entry.currency);
  const eqCurrency = entry.equivalentCurrency ? currencyOf(entry.equivalentCurrency) : null;
  const preTax = entry.taxAmount !== null ? Math.max(0, entry.amount - entry.taxAmount) : null;

  return [
    entry.id,
    account?.name ?? '',
    account?.last4 ?? '',
    account?.type ?? '',
    formatCsvAmount(entry.amount, currency, entry.direction),
    entry.currency,
    entry.title,
    entry.note,
    entry.occurredOn,
    formatCsvTime(entry.timeOfDay),
    entry.kind,
    entry.direction,
    entry.status,
    category?.name ?? '',
    subcategory?.name ?? '',
    category?.kind ?? '',
    formatColour(category?.colour),
    category?.icon ?? '',
    category?.emoji ?? '',
    book?.name ?? 'Home',
    entry.taxLabel ?? '',
    entry.taxRate !== null ? formatTaxRate(entry.taxRate) : '',
    entry.taxAmount !== null ? formatCsvAmount(entry.taxAmount, currency) : '',
    entry.taxIsManual ? 'true' : '',
    // A cost below nothing is written with the sign of money in.
    row.preTaxCost !== undefined
      ? formatCsvAmount(0 - row.preTaxCost, currency, 'inflow')
      : preTax !== null
        ? formatCsvAmount(preTax, currency, entry.direction)
        : '',
    entry.equivalentAmount !== null && eqCurrency
      ? formatCsvAmount(entry.equivalentAmount, eqCurrency)
      : '',
    entry.equivalentCurrency ?? '',
    entry.transferGroup ?? '',
    entry.loanId ?? '',
    goalIdOf(entry),
    entry.manualBudgetId ?? '',
    entry.excludedBudgetIds.join(','),
    entry.scheduleKind ?? '',
    entry.dueOn ?? '',
    entry.repeatEvery !== null ? String(entry.repeatEvery) : '',
    entry.repeatUnit ?? '',
    entry.repeatEndOn ?? '',
    entry.nextOccurrenceCreated ? 'true' : '',
    entry.seriesId ?? '',
    entry.seriesOn ?? '',
    entry.seriesDay !== null ? String(entry.seriesDay) : '',
    formatAttachmentsCell(row.attachments ?? []),
    entry.loanInterestAmount !== null ? formatCsvAmount(entry.loanInterestAmount, currency) : '',
  ];
}

/** Encodes entries into lossless 43-column v1 CSV, ordered oldest first. */
export function encodeEntriesCsv(
  rows: readonly CsvExportRow[],
  registry?: CurrencyRegistry,
): string {
  const activeRegistry = registry ?? ISO_REGISTRY;
  const sorted = [...rows].sort(compareRowsOldestFirst);
  const goalIdOf = goalIdWriter(sorted.map((r) => r.entry));
  const cells = sorted.map((r) => rowToCells(r, activeRegistry, goalIdOf));
  return serializeCsvRows(CSV_V1_HEADERS, cells);
}
