/** Whether a write would change a filed return (ADR 0046). */
import type { Book, BookId } from '../books/book';
import type { Category } from '../categories/category';
import type { CivilDate } from '../dates/civil-date';
import { countedAmount } from '../entries/counted-amount';
import { kindOf } from '../entries/countable-entries';
import type { Entry, EntryId } from '../entries/entry';
import type { CountableEntry } from '../entries/entry-facts';
import { filingCovers, type TaxFiling } from './tax-filing';
import { countsInReturnTotals, TAXED_ENTRY_KINDS, taxBookIds, taxLabelOf } from './tax-return';

/** The facts of an Entry the guard reads, as a write finds them or leaves them. */
export type GuardedEntry = Pick<
  Entry,
  | 'id'
  | 'kind'
  | 'status'
  | 'occurredOn'
  | 'bookId'
  | 'currency'
  | 'amount'
  | 'loanInterestAmount'
  | 'direction'
  | 'categoryId'
  | 'subcategoryId'
  | 'taxAmount'
  | 'taxRate'
  | 'taxLabel'
>;

export interface FiledTouch {
  /** The Covered Entries whose write changes a filed return, each counted once. */
  readonly entries: number;
  readonly filings: readonly TaxFiling[];
}

/** One side of a write of a Covered Entry. */
interface CoveredRow {
  readonly date: CivilDate;
  readonly bookId: BookId;
  readonly label: string | null;
  /** What the return shows of the Entry: a change in any of these changes the return. */
  readonly values: readonly unknown[];
}

const byId = (rows: readonly GuardedEntry[]): Map<EntryId, GuardedEntry> =>
  new Map(rows.map((row) => [row.id, row]));

/** A financed start shows its tax on a return, and never its amount. */
function financedRow(row: GuardedEntry): CoveredRow {
  const label = taxLabelOf(row.taxLabel);
  const { occurredOn, bookId, currency, taxAmount, taxRate } = row;
  return {
    date: occurredOn,
    bookId,
    label,
    values: [occurredOn, bookId, currency, taxAmount, taxRate, label],
  };
}

/** Reads a row as a return does; null when it is not a Covered Entry. */
function coveredRowOf(
  books: readonly Book[],
  categories: readonly Category[],
  financed: ReadonlySet<EntryId> | undefined,
): (row: GuardedEntry | undefined) => CoveredRow | null {
  const businessIds = taxBookIds('business', books);
  const sideKind = kindOf(categories);
  return (row) => {
    if (row === undefined || !businessIds.includes(row.bookId)) return null;
    if (financed?.has(row.id) === true) return financedRow(row);
    const taxed = (TAXED_ENTRY_KINDS as readonly string[]).includes(row.kind);
    const facts: CountableEntry = {
      amount: row.amount,
      loanInterestAmount: row.loanInterestAmount,
      currency: row.currency,
      direction: row.direction,
      status: row.status,
      kind: row.kind,
      categoryKind: sideKind(row),
      tax: taxed ? row.taxAmount : null,
    };
    if (!countsInReturnTotals(facts)) return null;
    const label = taxed ? taxLabelOf(row.taxLabel) : null;
    const rate = taxed ? row.taxRate : null;
    return {
      date: row.occurredOn,
      bookId: row.bookId,
      label,
      values: [
        row.occurredOn,
        row.bookId,
        countedAmount(row),
        row.currency,
        row.direction,
        facts.categoryKind,
        facts.tax,
        rate,
        label,
      ],
    };
  };
}

/** A filing with a label takes that label and no label; one without takes every label. */
function takes(filing: TaxFiling, row: CoveredRow): boolean {
  const label = taxLabelOf(filing.taxLabel);
  return (
    filingCovers(filing, row.date, row.bookId) &&
    (label === null || row.label === null || row.label === label)
  );
}

const unchanged = (a: CoveredRow, b: CoveredRow): boolean =>
  a.values.every((value, i) => value === b.values[i]);

/**
 * The filings a write would change, from the rows before and after it (matched by id); null when it
 * changes none. A row on one side only is new or gone. `books` and `categories` are those the rows
 * name, the ones the write itself adds included. `financed` names the financed starts
 * (`financedStarts`) of each side.
 */
export function touchedFilings({
  before,
  after,
  filings,
  books,
  categories,
  financed,
}: {
  before: readonly GuardedEntry[];
  after: readonly GuardedEntry[];
  filings: readonly TaxFiling[];
  books: readonly Book[];
  categories: readonly Category[];
  financed?: { before: ReadonlySet<EntryId>; after: ReadonlySet<EntryId> };
}): FiledTouch | null {
  const readBefore = coveredRowOf(books, categories, financed?.before);
  const readAfter = coveredRowOf(books, categories, financed?.after);
  const old = byId(before);
  const next = byId(after);
  const touched = new Set<TaxFiling>();
  let entries = 0;
  for (const id of new Set([...old.keys(), ...next.keys()])) {
    const sides = [readBefore(old.get(id)), readAfter(next.get(id))];
    const [a, b] = sides;
    if (a && b && unchanged(a, b)) continue;
    const hits = filings.filter((filing) => sides.some((row) => row && takes(filing, row)));
    for (const filing of hits) touched.add(filing);
    if (hits.length > 0) entries += 1;
  }
  if (entries === 0) return null;
  return { entries, filings: filings.filter((filing) => touched.has(filing)) };
}
