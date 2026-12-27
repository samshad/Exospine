import { chartText, useFormatting } from '@/components/domain';
import { useBooks, useMainCurrency } from '@/db';
import {
  type Book,
  type BookScope,
  civilDateParts,
  currenciesText,
  formatPeriodLabel,
  mainCurrencyFirst,
  narrowedTo,
  type Period,
  periodStatusText,
  quarterNet,
  taxBookPick,
  type TaxBookPick,
  taxPeriodTiles,
  taxPeriodTotals,
  type TaxTotalsGroup,
  taxYearRange,
} from '@/domain';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { SIDE_PANEL_QUERY } from '@/shared/lib/layout-queries';
import { loadState } from '@/shared/lib/load-status';
import type { PageAddress } from '@/shared/lib/modal-route';

import {
  customRangeTile,
  periodInYear,
  periodTile,
  type TaxReportData,
  tilesYearOf,
} from '../model/tax-report-data';
import { periodStatusesOf } from '../model/tax-report-filings';
import { taxFiguresTooLarge, taxSectionShape } from '../model/tax-report-tiles';
import { fullYearText, quarterNetText } from '../model/tax-report-texts';
import { taxReportSessionStore } from './report-session-storage';
import { useReportPage } from './use-report-page';
import { useTaxedEntries } from './use-taxed-entries';
import { useStartWrite, useTaxReportAddress } from './use-tax-report-address';
import { useTaxReportCsv } from './use-tax-report-csv';
import { useTaxReportPanel } from './use-tax-report-panel';
import { useTaxReportReads } from './use-tax-report-reads';

/** A quarter tile's net line, from the year's read; null while it says nothing. */
function useNetLine(
  groups: readonly TaxTotalsGroup[] | undefined,
  pick: TaxBookPick | null,
  books: readonly Book[],
) {
  const { settings, findCurrency } = useFormatting();
  return (quarter: Period): string | null => {
    if (groups === undefined || pick === null) return null;
    const result = quarterNet(groups, quarter, pick, books);
    if (result.kind === 'none') return null;
    if (result.kind === 'currencies') return currenciesText(result.count);
    const info = findCurrency(result.currency);
    return quarterNetText(chartText(info, settings).amountText(result.net));
  };
}

/** Container for the Tax Report: the address, the tiles' year and the reads behind the page. */
export function useTaxReport(scope: BookScope, address?: PageAddress): TaxReportData {
  const page = useReportPage(taxReportSessionStore, address);
  const booksRead = useBooks();
  const books = booksRead.data ?? [];
  const at = useTaxReportAddress(page, booksRead.data, scope);
  const { period, pick } = at;
  const stepped = page.session.tilesYear;
  const year =
    (period === null ? null : tilesYearOf(period, stepped)) ?? civilDateParts(page.today).year;
  const extra = useTaxReportPanel(page, pick);
  const filter = narrowedTo(extra.filter, period);
  const reads = useTaxReportReads({
    books: booksRead,
    filter,
    extra: extra.filter,
    period,
    pick,
    year,
    today: page.today,
  });
  useStartWrite(at, reads.opening);
  const taxed = useTaxedEntries({
    filter,
    pick,
    books,
    categories: reads.categories,
    enabled: period !== null,
  });
  const main = useMainCurrency();
  // The page's one load state: the figures' reads, folded into one, the panel's and the list's.
  const load = loadState([
    {
      isError: reads.status === 'error',
      isSuccess: reads.status === 'ready',
      refetch: () => {
        reads.retry();
        return Promise.resolve();
      },
    },
    // Until the address holds a period, nothing that could be narrowed is read.
    ...(period === null ? [] : extra.reads),
    ...taxed.reads,
    main,
  ]);
  const ready = load.status === 'ready';
  const netLine = useNetLine(ready ? reads.yearGroups : undefined, pick, books);
  const book = pick ?? at.asked;

  const choose = (next: Period) => {
    if (page.readOnly) return;
    page.update((before) => ({ ...before, tilesYear: null }));
    at.write(next, book);
  };
  const tiles = taxPeriodTiles(year);
  const statuses =
    ready &&
    period !== null &&
    pick !== null &&
    reads.filings !== undefined &&
    reads.taxedChosen !== undefined &&
    reads.taxed !== undefined
      ? periodStatusesOf(
          { pick, books, filings: reads.filings },
          { period, endDays: reads.taxedChosen },
          reads.taxed,
        )
      : null;
  const statusOf = (tile: Period): string | null =>
    statuses === null ? null : periodStatusText(statuses.tile(tile));
  // Null while loading, so that no figure and no 0 shows (N6).
  const blocks =
    ready && pick !== null && reads.chosen !== undefined
      ? taxPeriodTotals(reads.chosen, pick, books, reads.categories)
      : null;
  const empty = blocks?.every((block) => block.count === 0) === true;
  const shown = empty ? [] : (blocks ?? []);
  const shape = taxSectionShape(pick, books);
  const { categoriesOn } = page.session;
  const wide = useMediaQuery(SIDE_PANEL_QUERY);
  const csv = useTaxReportCsv({
    filter,
    filtered: extra.filtersCount > 0,
    period,
    pick,
    books,
    blocks: blocks === null ? null : shown,
  });
  return {
    ...load,
    csv,
    period:
      period === null
        ? null
        : {
            chosen: period,
            year,
            years: taxYearRange(reads.firstPosted, reads.filings ?? [], page.today),
            status: statuses?.chosen ?? null,
            quarters: tiles.quarters.map((tile) =>
              periodTile(tile, period, netLine(tile), undefined, statusOf(tile)),
            ),
            months: tiles.months.map((tile) =>
              periodTile(tile, period, null, undefined, statusOf(tile)),
            ),
            fullYear: periodTile(
              tiles.year,
              period,
              null,
              fullYearText(year),
              statusOf(tiles.year),
            ),
            customRange: customRangeTile(period),
            emptyName: empty ? formatPeriodLabel(period) : null,
          },
    filingSlot:
      period === null || pick === null
        ? null
        : {
            period,
            pick,
            status: statuses?.chosen ?? null,
            books,
            filings: reads.filings ?? [],
            filtersCount: extra.filtersCount,
            blocks: blocks === null ? null : mainCurrencyFirst(shown, main.data),
            today: page.today,
          },
    books,
    pick,
    // Only the screen puts the Main Currency first; the CSV file keeps its own order.
    blocks: mainCurrencyFirst(shown, main.data),
    shape,
    categories: reads.categories,
    categoriesOn,
    onCategories: (on) => {
      page.update((before) => ({ ...before, categoriesOn: on }));
    },
    filtersCount: extra.filtersCount,
    panel: extra.panel,
    onClearFilters: extra.clear,
    wide,
    tooLargeFilter:
      period !== null && taxFiguresTooLarge(shown, shape, categoriesOn) ? filter : null,
    taxed: ready ? taxed.list : null,
    onPeriod: choose,
    onYear: (next) => {
      if (period === null) return;
      const moved = periodInYear(period, next);
      if (moved === null) page.update((before) => ({ ...before, tilesYear: next }));
      else at.write(moved, book);
    },
    onBook: (to) => {
      if (period !== null) at.write(period, taxBookPick(to, books));
    },
  };
}
