import { useFormatting } from '@/components/domain';
import { taxReportNarrowing } from '@/db/reports';
import {
  ALL_BOOKS_SCOPE,
  type Book,
  encodeTaxReportCsv,
  taxReportCsvRows,
  type EntryFilter,
  type Period,
  type TaxBookPick,
  type TaxPeriodBlock,
  taxReportFileName,
} from '@/domain';

import type { TaxReportCsv } from '../model/tax-report-data';
import { useFilteredCsv } from './use-ledger-csv';
import { useViewCsv } from './use-view-csv';

interface Input {
  /** The page's own filter: the period and any extra filters. */
  readonly filter: EntryFilter;
  /** Whether extra filters are on. */
  readonly filtered: boolean;
  readonly period: Period | null;
  /** The corrected Book pick, never the address's. */
  readonly pick: TaxBookPick | null;
  readonly books: readonly Book[];
  /** The blocks the page draws: none in an empty period, null until every read is ready. */
  readonly blocks: readonly TaxPeriodBlock[] | null;
}

/**
 * The Tax Report's two files. "Figures" holds the totals on screen; "Entries" every Entry that counts
 * in the return, taxed or not, with Home left out unless Home is chosen.
 */
export function useTaxReportCsv(input: Input): TaxReportCsv {
  const { filter, filtered, period, pick, books, blocks } = input;
  const { findCurrency } = useFormatting();
  const ready = period !== null && pick !== null && blocks !== null;
  const nameOf = (kind: 'figures' | 'entries') =>
    period === null || pick === null ? '' : taxReportFileName(kind, period, pick, books, filtered);

  const figures = useViewCsv(
    ready && blocks.length > 0 ? encodeTaxReportCsv(blocks, period, findCurrency) : null,
    nameOf('figures'),
    ready ? 'ready' : 'loading',
  );
  const counted = pick === null || pick === 'all' ? 'business' : pick;
  const entries = useFilteredCsv(
    filter,
    ALL_BOOKS_SCOPE,
    nameOf('entries'),
    taxReportNarrowing(counted, books, 'counted'),
    taxReportCsvRows,
  );
  return { figures, entries: { busy: !ready || entries.busy, download: entries.download } };
}
