import {
  parseBookId,
  parseCivilDate,
  filedFiguresText,
  parseFiledFigures,
  parseTaxFilingId,
  type RecentlyDeletedItem,
  type TaxFiling,
  utcMillis,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { isCount, isRecord, isText, nullable } from '@/shared/lib/json-guards';
import { BIN_EXISTS } from './recently-deleted-row';
import { placeholders } from './sql-fragment';
import { TAX_FILING_COLUMNS } from './table-columns';

type TaxFilingPayload = Extract<RecentlyDeletedItem['payload'], { type: 'tax-filing' }>;

/**
 * The Tax Filing kept in a bin item's JSON; null when any field is wrong or missing. Kept figures
 * that are missing (an item from before them) or wrong read as null and keep the filing.
 */
export function taxFilingOf(raw: unknown): TaxFiling | null {
  if (!isRecord(raw)) return null;
  const id = isText(raw.id) ? parseTaxFilingId(raw.id) : null;
  const periodStart = isText(raw.periodStart) ? parseCivilDate(raw.periodStart) : null;
  const periodEnd = isText(raw.periodEnd) ? parseCivilDate(raw.periodEnd) : null;
  const filedOn = isText(raw.filedOn) ? parseCivilDate(raw.filedOn) : null;
  const book = isText(raw.bookId) ? parseBookId(raw.bookId) : null;
  if (!id?.ok || !periodStart?.ok || !periodEnd?.ok || !filedOn?.ok) return null;
  if (raw.bookId !== null && !book?.ok) return null;
  if (!nullable(isText)(raw.taxLabel) || !nullable(isText)(raw.note)) return null;
  if (!isCount(raw.createdAt) || !isCount(raw.updatedAt)) return null;
  return {
    id: id.value,
    periodStart: periodStart.value,
    periodEnd: periodEnd.value,
    filedOn: filedOn.value,
    taxLabel: raw.taxLabel,
    bookId: book?.ok ? book.value : null,
    note: raw.note,
    filedFigures: parseFiledFigures(raw.filedFigures),
    createdAt: utcMillis(raw.createdAt),
    updatedAt: utcMillis(raw.updatedAt),
  };
}

/** Removes the Tax Filing row. */
export function removeTaxFilingRowsStatements(payload: TaxFilingPayload): Statement[] {
  return [{ sql: 'DELETE FROM tax_filings WHERE id = ?', params: [payload.filing.id] }];
}

/**
 * Puts a Tax Filing back, guarded like the Tax Rate row. The restore check refuses the same return
 * filed again; a filing that is stored after the check holds the whole Restore back
 * (`restore-guards-rows`), so no guard against the same return stands here.
 */
export function reinsertTaxFilingRowsStatements(
  payload: TaxFilingPayload,
  itemId: string,
  updatedAt: number,
): Statement[] {
  const { filing } = payload;
  return [
    {
      sql: `INSERT INTO tax_filings (${TAX_FILING_COLUMNS.join(', ')})
        SELECT ${placeholders(TAX_FILING_COLUMNS.length)}
        WHERE ${BIN_EXISTS} AND NOT EXISTS (SELECT 1 FROM tax_filings WHERE id = ?)`,
      params: [
        filing.id,
        filing.periodStart,
        filing.periodEnd,
        filing.filedOn,
        filing.taxLabel,
        filing.bookId,
        filing.note,
        filing.createdAt,
        updatedAt,
        filedFiguresText(filing.filedFigures),
        itemId,
        filing.id,
      ],
    },
  ];
}
