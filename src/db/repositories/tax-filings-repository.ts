import {
  parseBookId,
  parseCivilDate,
  parseFiledFiguresText,
  parseTaxFilingId,
  type TaxFiling,
  utcMillis,
} from '@/domain';

import type { ReadClient, SqlValue } from '../client/db-client';
import { TAX_FILING_COLUMNS } from './table-columns';

interface TaxFilingRow extends Record<string, SqlValue> {
  id: string;
  period_start: string;
  period_end: string;
  filed_on: string;
  tax_label: string | null;
  book_id: string | null;
  note: string | null;
  created_at: number;
  updated_at: number;
  filed_figures: string | null;
}

/**
 * Every Tax Filing, oldest period first; a row whose id, dates or Book does not parse is skipped.
 * Figures that do not parse read as null and keep their filing.
 * A failed read rejects, so a caller never takes it for "no filings".
 */
export async function listTaxFilings(client: ReadClient): Promise<TaxFiling[]> {
  const rows = await client.query<TaxFilingRow>(
    `SELECT ${TAX_FILING_COLUMNS.join(', ')} FROM tax_filings
      ORDER BY period_start, period_end, id`,
  );
  return rows.flatMap((row): TaxFiling[] => {
    const id = parseTaxFilingId(row.id);
    const periodStart = parseCivilDate(row.period_start);
    const periodEnd = parseCivilDate(row.period_end);
    const filedOn = parseCivilDate(row.filed_on);
    const book = row.book_id === null ? null : parseBookId(row.book_id);
    if (!id.ok || !periodStart.ok || !periodEnd.ok || !filedOn.ok || book?.ok === false) return [];
    return [
      {
        id: id.value,
        periodStart: periodStart.value,
        periodEnd: periodEnd.value,
        filedOn: filedOn.value,
        taxLabel: row.tax_label,
        bookId: book?.value ?? null,
        note: row.note,
        filedFigures: parseFiledFiguresText(row.filed_figures),
        createdAt: utcMillis(row.created_at),
        updatedAt: utcMillis(row.updated_at),
      },
    ];
  });
}

/** True when the Device holds any Tax Filing, one that `listTaxFilings` skips too. */
export async function hasAnyTaxFilings(client: ReadClient): Promise<boolean> {
  const rows = await client.query<{ found: number }>(
    'SELECT EXISTS(SELECT 1 FROM tax_filings) AS found',
  );
  return rows[0]?.found === 1;
}
