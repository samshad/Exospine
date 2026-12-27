import {
  type BookId,
  type CategoryId,
  type CivilDate,
  filedFiguresText,
  type TaxFiling,
  type TaxFilingId,
  touchedFilings,
  utcMillis,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { placeholders } from '../repositories/sql-fragment';
import { TAX_FILING_COLUMNS } from '../repositories/table-columns';
import { testBook, testCategory } from './catalog-fixtures';
import { testEntry } from './entry-fixture';

/**
 * A Tax Filing of Q3 2026 for every Business Book with no tax label, so it covers the Entries of
 * the app's `tax-entry-seed`; override any field.
 */
export function testTaxFiling(id: string, over: Partial<TaxFiling> = {}): TaxFiling {
  return {
    id: id as TaxFilingId,
    periodStart: '2026-07-01' as CivilDate,
    periodEnd: '2026-09-30' as CivilDate,
    filedOn: '2026-10-15' as CivilDate,
    taxLabel: null,
    bookId: null,
    note: null,
    filedFigures: null,
    createdAt: utcMillis(1),
    updatedAt: utcMillis(1),
    ...over,
  };
}

/** Whether "Change a filed return?" would be asked for a new sale in Q3 2026. */
export function asksFiledReturn(filings: readonly TaxFiling[]): boolean {
  const studio = testBook({ id: 'studio' as BookId });
  const sales = testCategory({ id: 'cat-sales' as CategoryId, name: 'Sales', kind: 'income' });
  const sale = testEntry({
    bookId: studio.id,
    categoryId: sales.id,
    direction: 'inflow',
    occurredOn: '2026-08-01' as CivilDate,
  });
  const rows = { before: [], after: [sale] };
  return touchedFilings({ ...rows, filings, books: [studio], categories: [sales] }) !== null;
}

/** One insert that stores the filing exactly as given. */
export function taxFilingStatement(filing: TaxFiling): Statement {
  return {
    sql: `INSERT INTO tax_filings (${TAX_FILING_COLUMNS.join(', ')})
      VALUES (${placeholders(TAX_FILING_COLUMNS.length)})`,
    params: [
      filing.id,
      filing.periodStart,
      filing.periodEnd,
      filing.filedOn,
      filing.taxLabel,
      filing.bookId,
      filing.note,
      filing.createdAt,
      filing.updatedAt,
      filedFiguresText(filing.filedFigures),
    ],
  };
}
