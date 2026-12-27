import {
  filedFiguresText,
  findSameFiling,
  isActiveBook,
  refiledFilingId,
  sameReturnBooks,
  type Book,
  type FiledFigures,
  type TaxFiling,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { listBooks } from './books-repository';
import { listAllBinItems } from './recently-deleted-repository';
import { placeholders, updateRowStatement, upsertStamp } from './sql-fragment';
import { TAX_FILING_COLUMNS } from './table-columns';
import { listTaxFilings } from './tax-filings-repository';
import { listTaxPaid } from './tax-settlement-repository';

export interface SaveTaxFilingInput {
  /** A new filing keeps its `filedFigures` as handed in: nothing is read again for them. */
  readonly filing: TaxFiling;
  /** False for an edit, which changes the filing date and the note only. */
  readonly isNew: boolean;
  /**
   * Only on an edit: the figures that take the place of the kept ones. Left out, those stay as
   * stored, whatever the filing object carries. Never null: kept figures cannot be taken away.
   */
  readonly replaceFigures?: FiledFigures;
}

export interface SaveTaxFilingResult {
  readonly kind: 'saved' | 'already-filed' | 'book-gone' | 'book-archived' | 'filing-gone';
  /** The id a new filing is written under, when that is not the one handed in. */
  readonly id?: TaxFiling['id'];
}

async function readFilingsAndBooks(client: ReadClient) {
  const [filings, books] = await Promise.all([listTaxFilings(client), listBooks(client)]);
  return { filings, books };
}

const refused = (kind: SaveTaxFilingResult['kind']) => ({
  statements: [],
  result: { kind },
});

/**
 * Inserts the filing, or takes its date and note when the row with its id is its own (the same
 * `createdAt`, the opening of its window), so a repeated save keeps the figures of the first one.
 * Writes nothing when that id is another filing's, its Book is gone, or another row is already the
 * same return (a kept save that landed after the read), or when the row was saved later than this
 * press (a retry must not put back the date and note of an edit), or when nothing would change (a
 * retry must not outdate the next press). It is stamped newer than any Delete Marker of its id,
 * which an unmarked filing left there.
 */
function createTaxFilingStatement(
  filing: TaxFiling,
  books: readonly Book[],
  now: UtcMillis,
): Statement {
  const { id, periodStart, periodEnd, filedOn, taxLabel, bookId, note } = filing;
  const bookIds = sameReturnBooks(bookId, books);
  return {
    sql: `INSERT INTO tax_filings (${TAX_FILING_COLUMNS.join(', ')})
      SELECT ${placeholders(TAX_FILING_COLUMNS.length - 2)},
        MAX(?, COALESCE((SELECT MAX(deleted_at) + 1 FROM delete_markers
          WHERE table_name = 'tax_filings' AND row_id = ?), 0)), ?
      WHERE (? IS NULL OR EXISTS (SELECT 1 FROM books WHERE id = ?))
        AND NOT EXISTS (SELECT 1 FROM tax_filings
          WHERE id <> ? AND period_start = ? AND period_end = ? AND coalesce(tax_label, '') = ''
            AND (${bookIds.map(() => 'book_id IS ?').join(' OR ')}))
      ON CONFLICT(id) DO UPDATE SET filed_on = excluded.filed_on, note = excluded.note,
        ${upsertStamp('tax_filings')}
        WHERE tax_filings.created_at = excluded.created_at
          AND tax_filings.updated_at <= excluded.updated_at
          AND (tax_filings.filed_on IS NOT excluded.filed_on OR tax_filings.note IS NOT excluded.note)`,
    params: [
      ...[id, periodStart, periodEnd, filedOn, taxLabel, bookId, note, filing.createdAt, now, id],
      filedFiguresText(filing.filedFigures),
      ...[bookId, bookId],
      ...[id, periodStart, periodEnd, ...bookIds],
    ],
  };
}

/** `refiledFilingId` over the plan's `live` filings, Recently Deleted and the tax payments now. */
async function idToFileUnder(
  client: ReadClient,
  filing: TaxFiling,
  { live, books }: { live: readonly TaxFiling[]; books: readonly Book[] },
) {
  const unmarked = (await listAllBinItems(client)).flatMap(({ payload }) =>
    payload.type === 'tax-filing' ? [payload.filing] : [],
  );
  if (unmarked.length === 0) return filing.id;
  return refiledFilingId(filing, unmarked, { live, paid: await listTaxPaid(client) }, books);
}

/** Reads the live filings and Books, then refuses with nothing to write, or plans the one write. */
export async function planSaveTaxFiling(
  client: ReadClient,
  { filing, isNew, replaceFigures }: SaveTaxFilingInput,
  now: UtcMillis,
): Promise<{ statements: Statement[]; result: SaveTaxFilingResult }> {
  const { filings, books } = await readFilingsAndBooks(client);
  const saved = { kind: 'saved' } as const;
  if (!isNew) {
    // Unmarked and filed again meanwhile, another filing has this id: the edit is not for that one.
    const isOpened = filings.some(
      (live) => live.id === filing.id && live.createdAt === filing.createdAt,
    );
    if (!isOpened) return refused('filing-gone');
    const { id, filedOn, note } = filing;
    const columns = ['filed_on', 'note'];
    const values = [filedOn, note];
    if (replaceFigures !== undefined) {
      columns.push('filed_figures');
      values.push(filedFiguresText(replaceFigures));
    }
    const { sql, params = [] } = updateRowStatement('tax_filings', columns, values, id, now);
    const edit = { sql: `${sql} AND created_at = ?`, params: [...params, filing.createdAt] };
    return { statements: [edit], result: saved };
  }
  // The same opening time is this window's own filing, landed before its answer was heard.
  const same = findSameFiling(filing, filings, books);
  if (same !== null && same.createdAt !== filing.createdAt) return refused('already-filed');
  if (filing.bookId !== null) {
    const book = books.find((listed) => listed.id === filing.bookId);
    if (book === undefined) return refused('book-gone');
    if (!isActiveBook(book)) return refused('book-archived');
  }
  const isLive = filings.some((live) => live.id === filing.id);
  const id = isLive
    ? filing.id
    : (same?.id ?? (await idToFileUnder(client, filing, { live: filings, books })));
  return {
    statements: [createTaxFilingStatement({ ...filing, id }, books, now)],
    result: { kind: 'saved', id },
  };
}

/** What the write did, from a new read: a guard of the SQL may have held it back. */
export async function savedTaxFilingResult(
  client: ReadClient,
  { filing, isNew }: SaveTaxFilingInput,
  { id = filing.id }: SaveTaxFilingResult,
): Promise<SaveTaxFilingResult> {
  const { filings, books } = await readFilingsAndBooks(client);
  const written = filings.find((live) => live.id === id);
  // Under this id an Undo, or filing the period again, may have put another filing instead.
  if (written?.createdAt === filing.createdAt) return { kind: 'saved' };
  if (!isNew) return { kind: 'filing-gone' };
  return { kind: findSameFiling(filing, filings, books) !== null ? 'already-filed' : 'book-gone' };
}
