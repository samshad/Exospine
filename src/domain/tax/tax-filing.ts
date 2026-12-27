import { HOME_BOOK_ID, type BookId } from '../books/book';
import { type CivilDate, isWithin } from '../dates/civil-date';
import type { UtcMillis } from '../dates/instant';
import { err, ok, type Result } from '../result';
import type { FiledFigures } from './filed-figures';

/** Branded Tax Filing id. */
export type TaxFilingId = string & { readonly __brand: 'TaxFilingId' };

/** Non-empty, no leading or trailing spaces; the only way to make a TaxFilingId from text. */
export function parseTaxFilingId(raw: string): Result<TaxFilingId, 'invalid-tax-filing-id'> {
  if (raw === '' || raw !== raw.trim()) return err('invalid-tax-filing-id');
  return ok(raw as TaxFilingId);
}

/** A Tax Period the person has filed a return for. */
export interface TaxFiling {
  readonly id: TaxFilingId;
  readonly periodStart: CivilDate;
  readonly periodEnd: CivilDate;
  readonly filedOn: CivilDate;
  /** A label covers the Entries with that label and those with no label; null covers every Entry. */
  readonly taxLabel: string | null;
  /** Null for every Business Book. */
  readonly bookId: BookId | null;
  readonly note: string | null;
  /** The figures it was filed with; null when they are not known. */
  readonly filedFigures: FiledFigures | null;
  readonly createdAt: UtcMillis;
  readonly updatedAt: UtcMillis;
}

/** Whether the filed return takes in this Book. Home is never filed. */
export function filingCoversBook(filing: TaxFiling, bookId: BookId): boolean {
  return filing.bookId === null ? bookId !== HOME_BOOK_ID : filing.bookId === bookId;
}

/** Whether the filed return takes in this date and Book; a tax label is not looked at here. */
export function filingCovers(filing: TaxFiling, date: CivilDate, bookId: BookId): boolean {
  return isWithin(date, filing.periodStart, filing.periodEnd) && filingCoversBook(filing, bookId);
}
