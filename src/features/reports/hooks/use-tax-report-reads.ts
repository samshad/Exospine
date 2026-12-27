import { type useBooks, useCategories } from '@/db';
import {
  taxReportNarrowing,
  useBreakdownGroups,
  useReportPostedSpan,
  useTaxOpeningReads,
} from '@/db/reports';
import {
  type CivilDate,
  EMPTY_FILTER,
  type EntryFilter,
  narrowedTo,
  type Period,
  startOfMonth,
  type TaxBookPick,
  taxPeriodTiles,
} from '@/domain';
import { loadState } from '@/shared/lib/load-status';

interface Input {
  readonly books: ReturnType<typeof useBooks>;
  /** The chosen period with the panel's choices, and those choices alone, for the tiles' year. */
  readonly filter: EntryFilter;
  readonly extra: EntryFilter;
  readonly period: Period | null;
  readonly pick: TaxBookPick | null;
  /** The year of the tiles. */
  readonly year: number;
  readonly today: CivilDate;
}

/**
 * The Tax Report's reads and their load state. The filings and the tax of all time are read with
 * and without a period in the address, for `opening` and the statuses; with a period, also the
 * chosen period and the tiles' year. What a status rests on is never narrowed by the panel or Book.
 */
export function useTaxReportReads(input: Input) {
  const { books, filter, extra, period, pick, year, today } = input;
  const list = books.data ?? [];
  const opens = period === null && books.data !== undefined;
  // The opening period, the years offered and the statuses are never narrowed by the panel.
  const withTax = taxReportNarrowing('business', list, 'taxed');
  const opened = useTaxOpeningReads({ books: books.data, pick, today });
  const [taxed, filings] = opened.reads;
  const reading = period !== null && pick !== null;
  const counted = taxReportNarrowing(pick ?? 'all', list, 'counted');
  const chosen = useBreakdownGroups(filter, counted, reading);
  const tilesYear = taxPeriodTiles(year).year;
  const shownYear = useBreakdownGroups(narrowedTo(extra, tilesYear), counted, reading);
  // The all-time read gives months: custom dates can end inside one, so its days are read apart.
  const lastDay = period?.to ?? null;
  const endDays = {
    ...narrowedTo(EMPTY_FILTER, period),
    from: lastDay === null ? null : startOfMonth(lastDay),
  };
  const taxedChosen = useBreakdownGroups(endDays, withTax, reading);
  const span = useReportPostedSpan(EMPTY_FILTER, undefined, true);
  // The Tax switch is the hub's read: a later failure of it leaves the report as it is.
  const categories = useCategories();

  // A cached answer being read again could be stale, so the opening period waits for it.
  const opening =
    opens && opened.isCurrent && opened.opening !== null ? opened.opening.period : null;
  const load =
    period === null
      ? loadState(opens ? [books, taxed, filings] : [books])
      : loadState([books, categories, chosen, shownYear, span, filings, taxed, taxedChosen]);
  return {
    ...load,
    opening,
    chosen: chosen.data,
    yearGroups: shownYear.data,
    /** Undefined until read: a status is never worked out from a missing read. */
    filings: filings.data,
    taxed: taxed.data,
    taxedChosen: taxedChosen.data,
    categories: categories.data ?? [],
    // Until it is read, the shown year stands in, so "Next year" goes one year on and not to this year.
    firstPosted: span.data === undefined ? tilesYear.from : (span.data?.first ?? null),
  };
}
