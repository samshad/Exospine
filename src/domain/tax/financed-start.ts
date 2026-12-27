/**
 * The financed start (ADR 0056): the one Loan row that carries purchase tax. It is the first
 * Principal row of a Borrowed Loan with no Account in a Business Book, Posted, with tax.
 */
import type { Book } from '../books/book';
import type { CsvExportRow } from '../csv/csv-encode';
import { compareCivilDates } from '../dates/civil-date';
import type { Entry, EntryId } from '../entries/entry';
import type { Loan } from '../loans/loan';
import { NO_TAX_FIELDS } from '../entries/entry';
import type { MinorUnits } from '../money/money';
import { err, ok, type Result } from '../result';
import { inclusiveTax } from './inclusive-tax';
import { validateTaxFields } from './tax-fields';

export type FinancedStartLoan = Pick<Loan, 'id' | 'direction' | 'startMode' | 'accountId'>;

export type FinancedStartRow = Pick<
  Entry,
  | 'id'
  | 'loanId'
  | 'kind'
  | 'status'
  | 'accountId'
  | 'bookId'
  | 'occurredOn'
  | 'createdAt'
  | 'taxRate'
  | 'taxAmount'
>;

type Books = readonly Pick<Book, 'id' | 'kind'>[];

/** Whether the start of this Loan may carry tax: Borrowed, no Account, in a Business Book. */
export const canCarryFinancedTax = (
  loan: Omit<FinancedStartLoan, 'id'>,
  bookId: Book['id'],
  books: Books,
): boolean =>
  loan.direction === 'borrowed' &&
  loan.startMode === 'none' &&
  loan.accountId === null &&
  books.some((book) => book.id === bookId && book.kind === 'business');

/** The five tax fields of the start row. */
export type StartTax = Pick<
  Entry,
  'taxRateId' | 'taxLabel' | 'taxRate' | 'taxAmount' | 'taxIsManual'
>;

/**
 * The tax the start row is saved with. `wished` is what the person gave, undefined to keep the
 * `stored` one: tax from a rate then follows a changed amount, Hand-entered Tax stays.
 */
export function startRowTax({
  loan,
  books,
  amount,
  wished,
  stored,
}: {
  loan: Pick<Loan, 'direction' | 'startMode' | 'accountId' | 'bookId'>;
  books: Books;
  amount: MinorUnits;
  wished: StartTax | undefined;
  stored: (StartTax & { readonly amount: MinorUnits }) | null;
}): Result<StartTax, 'tax-exceeds-amount'> {
  if (!canCarryFinancedTax(loan, loan.bookId, books)) return ok(NO_TAX_FIELDS);
  const kept: StartTax = stored ?? NO_TAX_FIELDS;
  const { taxRateId, taxLabel, taxRate, taxAmount, taxIsManual } = wished ?? kept;
  const tax = { taxRateId, taxLabel, taxRate, taxAmount, taxIsManual };
  const follows = wished === undefined && stored !== null && amount !== stored.amount;
  if (follows && !taxIsManual && taxRate !== null) {
    return ok({ ...tax, taxAmount: inclusiveTax(amount, taxRate) });
  }
  // A stored pair that is left alone is not judged again.
  if (wished === undefined && !follows) return ok(tax);
  const checked = validateTaxFields({ ...tax, amount });
  return checked.ok ? ok(tax) : err('tax-exceeds-amount');
}

/** Earliest date, then creation, then id: the order of `FIRST_PRINCIPAL_OF_LOAN`. */
const earlier = (a: FinancedStartRow, b: FinancedStartRow): number =>
  compareCivilDates(a.occurredOn, b.occurredOn) ||
  a.createdAt - b.createdAt ||
  (a.id < b.id ? -1 : 1);

/**
 * The ids of the financed starts among `rows`, which must hold every Principal row of the Loans
 * asked about; other rows are passed over. The SQL twin is `FINANCED_START_SQL`.
 */
export function financedStarts(
  loans: readonly FinancedStartLoan[],
  rows: readonly FinancedStartRow[],
  books: readonly Pick<Book, 'id' | 'kind'>[],
): ReadonlySet<EntryId> {
  const first = new Map<string, FinancedStartRow>();
  for (const row of rows) {
    if (row.kind !== 'loan-principal' || row.loanId === null) continue;
    const found = first.get(row.loanId);
    if (found === undefined || earlier(row, found) < 0) first.set(row.loanId, row);
  }
  const starts = loans.flatMap((loan) => {
    const row = first.get(loan.id);
    const taxed =
      row?.status === 'posted' &&
      row.accountId === null &&
      canCarryFinancedTax(loan, row.bookId, books) &&
      (row.taxRate !== null || row.taxAmount !== null);
    return taxed ? [row.id] : [];
  });
  return new Set(starts);
}

/** A financed start counts 0 in full, so its cost before tax is its tax taken off. */
export const financedPreTax = (tax: MinorUnits | null): MinorUnits =>
  (0 - (tax ?? 0)) as MinorUnits;

/**
 * The rows of the Tax Report's Entries CSV. The only Loan Principal it holds is a financed start,
 * whose `pre_tax_amount` is its cost before tax, so that the column (else `amount`) adds up to the
 * report. No other export asks.
 */
export function taxReportCsvRows(rows: readonly CsvExportRow[]): CsvExportRow[] {
  return rows.map((row) =>
    row.entry.kind === 'loan-principal'
      ? { ...row, preTaxCost: financedPreTax(row.entry.taxAmount) }
      : row,
  );
}
