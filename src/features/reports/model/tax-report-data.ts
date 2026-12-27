import {
  type Book,
  type BookScope,
  type Category,
  civilDateParts,
  type EntryFilter,
  type FilingSlot,
  formatPeriodLabel,
  type Period,
  quarterNumber,
  type TaxBookPick,
  type TaxPeriodBlock,
  type TaxPeriodStatus,
  taxPeriodTiles,
} from '@/domain';
import type { LoadStatus } from '@/shared/lib/load-status';

import {
  EMPTY_PANEL_SESSION,
  isEmptyPanelSession,
  isPanelSession,
  type LedgerPanel,
  type PanelSession,
} from './ledger-data';
import type { LedgerCsv } from './ledger-owner';
import type { TaxedEntriesData } from './taxed-entry-row';
import type { TaxSectionShape } from './tax-report-tiles';
import { CUSTOM_RANGE_TEXT } from './tax-report-texts';

/** The panel part and the page's own picks. No Book: that is in the address. */
export interface TaxReportSession extends PanelSession {
  /** The year stepped to under custom dates; null while the tiles follow the chosen period. */
  readonly tilesYear: number | null;
  /** The "Category breakdown" switch. */
  readonly categoriesOn: boolean;
}

export const EMPTY_TAX_REPORT_SESSION: TaxReportSession = {
  tilesYear: null,
  categoriesOn: false,
  ...EMPTY_PANEL_SESSION,
};

export function isTaxReportSession(value: unknown): value is TaxReportSession {
  return (
    isPanelSession(value) &&
    'tilesYear' in value &&
    (value.tilesYear === null || Number.isInteger(value.tilesYear)) &&
    'categoriesOn' in value &&
    typeof value.categoriesOn === 'boolean'
  );
}

export const isEmptyTaxReportSession = (session: TaxReportSession): boolean =>
  session.tilesYear === null && !session.categoriesOn && isEmptyPanelSession(session);

/** The address period when it is one the report offers; a week, a Cycle or All time is none. */
export function taxAddressPeriod(period: Period | null): Period | null {
  if (period === null) return null;
  const { kind } = period;
  return kind === 'month' || kind === 'quarter' || kind === 'year' || kind === 'custom'
    ? period
    : null;
}

/** The year the tiles show: the period's; under custom dates the one stepped to, else its end's. */
export function tilesYearOf(period: Period, stepped: number | null): number | null {
  if (period.from === null) return null;
  if (period.kind !== 'custom') return civilDateParts(period.from).year;
  return stepped ?? civilDateParts(period.to).year;
}

/** The same month, quarter or year of another year; null for custom dates, which stay. */
export function periodInYear(period: Period, year: number): Period | null {
  if (period.from === null) return null;
  const tiles = taxPeriodTiles(year);
  switch (period.kind) {
    case 'month':
      return tiles.months[civilDateParts(period.from).month - 1] ?? null;
    case 'quarter':
      return tiles.quarters[quarterNumber(period.from) - 1] ?? null;
    case 'year':
      return tiles.year;
    default:
      return null;
  }
}

export interface PeriodTile {
  readonly period: Period;
  readonly label: string;
  /** The second line: a quarter's net or the chosen custom dates; null when there is none. */
  readonly line: string | null;
  /** "Filed" or "Partly filed" on a line of its own; null when there is none. */
  readonly status: string | null;
  /** The accessible name: the visible texts joined. */
  readonly name: string;
  readonly pressed: boolean;
}

/** Whether two of the report's periods are the same one: what presses a tile. */
export const isChosenPeriod = (period: Period, chosen: Period): boolean =>
  chosen.kind === period.kind && chosen.from === period.from;

export function periodTile(
  period: Period,
  chosen: Period,
  line: string | null = null,
  label: string = formatPeriodLabel(period),
  status: string | null = null,
): PeriodTile {
  return {
    period,
    label,
    line,
    status,
    name: [label, line, status].filter((text) => text !== null).join(', '),
    pressed: isChosenPeriod(period, chosen),
  };
}

/** The custom dates button: pressed, and naming the dates, only while they are the chosen period. */
export function customRangeTile(chosen: Period): PeriodTile {
  const pressed = chosen.kind === 'custom';
  const dates = pressed ? formatPeriodLabel(chosen) : null;
  return { ...periodTile(chosen, chosen, dates, CUSTOM_RANGE_TEXT), pressed };
}

/** What the page shows once the address holds a period. */
export interface TaxReportPeriodData {
  readonly chosen: Period;
  /** The year of the tiles, and the years the arrows offer. */
  readonly year: number;
  readonly years: { readonly from: number; readonly to: number };
  readonly quarters: readonly PeriodTile[];
  readonly months: readonly PeriodTile[];
  readonly fullYear: PeriodTile;
  readonly customRange: PeriodTile;
  /** The chosen period's name once it is read and holds nothing. */
  readonly emptyName: string | null;
  /** Of the chosen period, for the Books in view; null until the report is ready. */
  readonly status: TaxPeriodStatus | null;
}

/** The two files of "Download CSV"; both busy until every read is ready. */
export interface TaxReportCsv {
  readonly figures: LedgerCsv;
  readonly entries: LedgerCsv;
}

export interface TaxReportData {
  readonly csv: TaxReportCsv;
  readonly status: LoadStatus;
  readonly retry: () => void;
  readonly period: TaxReportPeriodData | null;
  /** Null only while the address holds no period or no pick. */
  readonly filingSlot: FilingSlot | null;
  readonly books: readonly Book[];
  /** Null until the Books are read. */
  readonly pick: TaxBookPick | null;
  /** The figures, one per currency; none while loading and in an empty period. */
  readonly blocks: readonly TaxPeriodBlock[];
  readonly shape: TaxSectionShape;
  readonly categories: readonly Category[];
  readonly categoriesOn: boolean;
  readonly onCategories: (on: boolean) => void;
  /** How many Filters-panel kinds are on. */
  readonly filtersCount: number;
  readonly panel: LedgerPanel;
  /** Takes the extra filters off; the period, the Book and the Category switch stay. */
  readonly onClearFilters: () => void;
  /** Room for tables with column heads. */
  readonly wide: boolean;
  /** The Entries behind the figures, while one of them is too large to show; null otherwise. */
  readonly tooLargeFilter: EntryFilter | null;
  /** The "Taxed entries" list; null while loading, and when nothing is taxed. */
  readonly taxed: TaxedEntriesData | null;
  readonly onPeriod: (period: Period) => void;
  readonly onYear: (year: number) => void;
  readonly onBook: (scope: BookScope) => void;
}
