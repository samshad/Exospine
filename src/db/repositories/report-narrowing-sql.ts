import {
  type Book,
  type BookId,
  type EntryKind,
  type NumberMarks,
  parseTaxRate,
  type ReportFilter,
  reportBookIds,
  type ReportTaxChoice,
  SIDE_ENTRY_KINDS,
  TAXED_ENTRY_KINDS,
  type TaxRate,
} from '@/domain';

import { ENTRY_BOOK_SQL } from './book-scope-sql';
import { FIRST_PRINCIPALS } from './loan-statements';
import { joinFragments, placeholders, POSTED, type SqlFragment } from './sql-fragment';

const TAXED_KINDS_SQL = TAXED_ENTRY_KINDS.map((kind) => `'${kind}'`).join(', ');

export const TAX_SET_SQL = '(e.tax_rate IS NOT NULL OR e.tax_amount IS NOT NULL)';

/** The SQL twin of `financedStarts`, on the `e` alias. */
export const FINANCED_START_SQL = `(e.kind = 'loan-principal' AND e.${POSTED}
  AND e.account_id IS NULL AND ${TAX_SET_SQL}
  AND e.id IN (SELECT fp.id FROM (${FIRST_PRINCIPALS}) fp
    JOIN loans fs ON fs.id = fp.loan_id JOIN books fb ON fb.id = fp.book_id
    WHERE fs.direction = 'borrowed' AND fs.start_mode = 'none'
      AND fs.account_id IS NULL AND fb.kind = 'business'))`;

/** A column of the start's counted Category (`fc`), read for a financed start alone. */
const startCategory = (column: string, plain: string, more = ''): string =>
  `CASE WHEN ${FINANCED_START_SQL} THEN (SELECT ${column} FROM loans fl
    JOIN categories fc ON fc.id = fl.counted_category_id WHERE fl.id = e.loan_id${more})
    ELSE ${plain} END`;

/** The Category and Subcategory a report's filter reads: a financed start has its Loan's. */
export const REPORT_CATEGORY_SQL = startCategory('COALESCE(fc.parent_id, fc.id)', 'e.category_id');
export const REPORT_SUBCATEGORY_SQL = startCategory(
  'fc.id',
  'e.subcategory_id',
  ' AND fc.parent_id IS NOT NULL',
);

/**
 * The one "has tax" condition (D9), on the `e` alias: the SQL twin of `entryHasTax`, and of
 * `financedStarts` for the one Loan row that has tax.
 */
export const ENTRY_HAS_TAX_SQL = `((e.kind IN (${TAXED_KINDS_SQL}) AND ${TAX_SET_SQL}) OR ${FINANCED_START_SQL})`;

/**
 * What the Custom Report or the Tax Report narrows by beyond the Entries filter: the Books (null is
 * every Book), the Tax choice (Tax off is `any`, see `withTaxSetting`) and the rate it reads as.
 */
export interface ReportNarrowing {
  readonly bookIds: readonly BookId[] | null;
  readonly tax: ReportTaxChoice;
  /** The `rate` choice's typed rate; null when it does not read, which narrows nothing. */
  readonly taxRate: TaxRate | null;
  /** The Entry kinds to read; left out, `SIDE_ENTRY_KINDS`. */
  readonly kinds?: readonly EntryKind[];
  /** A ledger's read: nothing above narrows, no kind and no Book. */
  readonly everyEntry?: boolean;
  /** Tax is off: a financed start counts only its tax, so it is no row at all. */
  readonly noStarts?: boolean;
}

/**
 * The narrowing of a report filter already through `withTaxSetting`: the Books its picks name now
 * and the rate its text reads as with the person's marks. One builder for the reads and the CSV.
 */
export function reportNarrowing(
  f: ReportFilter,
  books: readonly Book[],
  marks: NumberMarks,
  taxOn = true,
): ReportNarrowing {
  const rate = f.tax.kind === 'rate' ? parseTaxRate(f.tax.rateText, marks) : null;
  return {
    bookIds: reportBookIds(f.books, books),
    tax: f.tax,
    taxRate: rate?.ok === true ? rate.value : null,
    ...(taxOn ? {} : { noStarts: true }),
  };
}

function taxFragment(n: ReportNarrowing): SqlFragment | null {
  switch (n.tax.kind) {
    case 'any':
      return null;
    case 'with':
      return { sql: ENTRY_HAS_TAX_SQL, params: [] };
    case 'without':
      return { sql: `NOT ${ENTRY_HAS_TAX_SQL}`, params: [] };
    case 'rate':
      return n.taxRate === null
        ? null
        : { sql: `${ENTRY_HAS_TAX_SQL} AND e.tax_rate = ?`, params: [n.taxRate] };
  }
}

/**
 * The SQL twin of `reportEntryMatches` beyond the Entries filter, over `entries e` with the
 * Category join: only Entries of the narrowing's kinds that have a Category Kind, in the Books
 * picked, with the Tax chosen; and the financed starts, whatever the kinds. With a return's kinds (`RETURN_ENTRY_KINDS`) the domain reference
 * for what counts is `countsInReturnTotals`. An empty Book list matches nothing. Posted-only and
 * the rest come from the shared Entries reads.
 */
export function reportNarrowingSql(n: ReportNarrowing): SqlFragment {
  if (n.everyEntry === true) return { sql: '1', params: [] };
  const entryKinds = n.kinds ?? SIDE_ENTRY_KINDS;
  const kinds: SqlFragment = {
    sql: `((e.kind IN (${placeholders(entryKinds.length)}) AND c.kind IS NOT NULL)${
      n.noStarts === true ? '' : ` OR ${FINANCED_START_SQL}`
    })`,
    params: [...entryKinds],
  };
  const books: SqlFragment | null =
    n.bookIds === null
      ? null
      : n.bookIds.length === 0
        ? { sql: '0', params: [] }
        : {
            sql: `${ENTRY_BOOK_SQL} IN (${placeholders(n.bookIds.length)})`,
            params: [...n.bookIds],
          };
  const parts = [kinds, books, taxFragment(n)].filter((p): p is SqlFragment => p !== null);
  return joinFragments(parts, ' AND ');
}
