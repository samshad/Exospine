import type {
  Account,
  Attachment,
  Book,
  Category,
  CsvExportRow,
  Entry,
  EntryFilter,
  EntryId,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { listAccounts } from './accounts-repository';
import { attachmentsByEntry } from './attachments-repository';
import { listBooks } from './books-repository';
import { listCategories } from './categories-repository';
import { type FilterSqlContext, listedWhere } from './entry-filter-sql';
import { type EntryRow, rowToEntry } from './entry-row';
import { ENTRY_SELECT_COLUMNS } from './filtered-entries';

const OLDEST_FIRST =
  'e.occurred_on ASC, COALESCE(e.time_of_day, -1) ASC, e.created_at ASC, e.id ASC';

interface ExportCatalog {
  accounts: Map<string, Account>;
  categories: Map<string, Category>;
  books: Map<string, Book>;
  attachments: Map<EntryId, Attachment[]>;
}

async function loadExportCatalog(client: ReadClient): Promise<ExportCatalog> {
  const [accounts, categories, books, attachments] = await Promise.all([
    listAccounts(client),
    listCategories(client),
    listBooks(client),
    attachmentsByEntry(client),
  ]);
  return {
    accounts: new Map(accounts.map((a) => [a.id, a])),
    categories: new Map(categories.map((c) => [c.id, c])),
    books: new Map(books.map((b) => [b.id, b])),
    attachments,
  };
}

function hydrateRows(rows: readonly EntryRow[], catalog: ExportCatalog): CsvExportRow[] {
  const out: CsvExportRow[] = [];
  for (const row of rows) {
    const entry: Entry | null = rowToEntry(row);
    if (entry === null) continue;
    out.push({
      entry,
      account: entry.accountId ? (catalog.accounts.get(entry.accountId) ?? null) : null,
      category: entry.categoryId ? (catalog.categories.get(entry.categoryId) ?? null) : null,
      subcategory: entry.subcategoryId
        ? (catalog.categories.get(entry.subcategoryId) ?? null)
        : null,
      book: catalog.books.get(entry.bookId) ?? null,
      attachments: catalog.attachments.get(entry.id) ?? [],
    });
  }
  return out;
}

/** Every Entry (including scheduled/skipped) ordered oldest first, with joined metadata. */
export async function listAllEntriesForExport(client: ReadClient): Promise<CsvExportRow[]> {
  const [rows, catalog] = await Promise.all([
    client.query<EntryRow>(
      `SELECT ${ENTRY_SELECT_COLUMNS} FROM entries e ORDER BY ${OLDEST_FIRST}`,
    ),
    loadExportCatalog(client),
  ]);
  return hydrateRows(rows, catalog);
}

/**
 * Entries matching `EntryFilter`, Posted unless it chooses a paid status, ordered oldest first, with
 * joined metadata.
 */
export async function listFilteredEntriesForExport(
  client: ReadClient,
  f: EntryFilter,
  ctx: FilterSqlContext,
): Promise<CsvExportRow[]> {
  const { joins, where } = listedWhere(f, ctx);
  const sql = `SELECT ${ENTRY_SELECT_COLUMNS} FROM entries e ${joins}
    WHERE ${where.sql}
    ORDER BY ${OLDEST_FIRST}`;
  const [rows, catalog] = await Promise.all([
    client.query<EntryRow>(sql, where.params),
    loadExportCatalog(client),
  ]);
  return hydrateRows(rows, catalog);
}
