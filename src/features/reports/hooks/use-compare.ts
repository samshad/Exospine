import { useFormatting } from '@/components/domain';
import { reportNarrowing, useMainCurrency, useRecentlyDeleted, useReportTotals } from '@/db';
import {
  type Book,
  type CivilDate,
  compareBlocks,
  type CompareBlock,
  compareDefaults,
  type CompareFileSides,
  compareFileParts,
  compareKindShown,
  encodeCompareCsv,
  hasBusinessBook,
  mainCurrencyFirst,
  type Period,
  type ReportBookPick,
  type ReportFilter,
  type ReportPeriod,
  type ReportPeriodContext,
  type ReportViewSettings,
  resolveReportPeriod,
  toEntryFilter,
} from '@/domain';
import type { RefetchableQuery } from '@/shared/lib/load-status';

import {
  compareBookSide,
  type CompareData,
  compareNotes,
  compareTooLarge,
  periodNames,
} from '../model/compare-view';

export interface CompareRead {
  /** The reads of both sides, for the screen's one status. */
  readonly reads: readonly RefetchableQuery[];
  readonly data: CompareData;
  /** The two sides as a file name and the CSV header write them. */
  readonly fileSides: CompareFileSides;
  /** The file's text; null when there is no row to write. */
  readonly csvRows: string | null;
  /** Read and loaded, and neither side holds anything. */
  readonly empty: boolean;
}

/**
 * Compare's reads (rule 14): the totals of side A and of side B, each with every other filter
 * applied. Period vs period resolves each side's period over the filter's Books; Book vs Book reads
 * the filter's period with each side's Book. Only while Compare is shown.
 */
export function useCompare(input: {
  effective: ReportFilter;
  resolved: Period;
  books: readonly Book[];
  settings: ReportViewSettings;
  taxOn: boolean;
  today: CivilDate;
  periodCtx: Omit<ReportPeriodContext, 'today'>;
  enabled: boolean;
}): CompareRead {
  const { effective, resolved, books, settings, taxOn, today, periodCtx, enabled } = input;
  const { marks, findCurrency } = useFormatting();
  // Its error and Retry are covered by the screen, which reads it too (useReportResults).
  const bin = useRecentlyDeleted();
  const main = useMainCurrency();
  const ctx = { today, ...periodCtx };
  const sides = compareDefaults(settings, effective.period, ctx);
  const kind = compareKindShown(settings, books);
  const periods = kind === 'periods';
  const entryOf = (period: ReportPeriod) =>
    toEntryFilter(effective, periods ? resolveReportPeriod(period, ctx) : resolved);
  const narrowingOf = (book: ReportBookPick) =>
    reportNarrowing(periods ? effective : { ...effective, books: [book] }, books, marks, taxOn);
  const a = useReportTotals(entryOf(sides.periodA), narrowingOf(sides.bookA), enabled);
  const b = useReportTotals(entryOf(sides.periodB), narrowingOf(sides.bookB), enabled);
  const blocks: CompareBlock[] = compareBlocks(a.data ?? [], b.data ?? [], taxOn);
  // A side that is still loading or failed reads as zero: no file until both sides are really read.
  const bothRead = a.isSuccess && b.isSuccess;
  const bookSides = {
    a: compareBookSide(sides.bookA, books),
    b: compareBookSide(sides.bookB, books),
  };
  const fileSides: CompareFileSides = periods
    ? {
        kind: 'periods',
        a: resolveReportPeriod(sides.periodA, ctx),
        b: resolveReportPeriod(sides.periodB, ctx),
      }
    : { kind: 'books', a: sides.bookA, b: sides.bookB };
  const parts = compareFileParts(fileSides, books);
  return {
    reads: [a, b, main],
    data: {
      kind,
      kindChoice: hasBusinessBook(books),
      sides,
      bookSides,
      names: periods ? periodNames(sides) : { a: bookSides.a.label, b: bookSides.b.label },
      notes: compareNotes(kind, sides, books, bin.data),
      // Only the screen puts the Main Currency first; the CSV file keeps its own order.
      blocks: mainCurrencyFirst(blocks, main.data),
      tooLarge: compareTooLarge(blocks),
    },
    fileSides,
    csvRows:
      blocks.length === 0 || !bothRead
        ? null
        : encodeCompareCsv(blocks, { aHeader: parts.a, bHeader: parts.b, info: findCurrency }),
    empty: bothRead && blocks.length === 0,
  };
}
