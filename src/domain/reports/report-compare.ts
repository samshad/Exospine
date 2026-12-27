import type { Book } from '../books/book';
import { hasBusinessBook } from '../books/book-scope';
import {
  canStepReportPeriod,
  stepReportPeriod,
  type ReportPeriod,
  type ReportPeriodContext,
  type RollingPreset,
} from '../dates/rolling-period';
import { compareCurrencyCodes, type CurrencyCode } from '../money/currency-code';
import { addTotalAmounts, negateTotal, type TotalAmount } from '../money/total-amount';
import { reportBookIds, type ReportBookPick } from './report-filter';
import type { CompareKind, ReportViewSettings } from './report-state';
import { TOTAL_LINES, zeroTotals, type ReportTotals } from './report-totals';

type CompareSettings = Pick<
  ReportViewSettings,
  'compareKind' | 'periodA' | 'periodB' | 'bookA' | 'bookB'
>;

/** The two sides as shown: what is stored, else the defaults (stories 71, 72, 75). */
export interface CompareSides {
  readonly periodA: ReportPeriod;
  readonly periodB: ReportPeriod;
  readonly bookA: ReportBookPick;
  readonly bookB: ReportBookPick;
}

const rolling = (preset: RollingPreset): ReportPeriod => ({ kind: 'rolling', preset });

/** This month, quarter and year step back to the Last ones, so the label keeps rolling. */
const ROLLING_BEFORE: Partial<Record<RollingPreset, RollingPreset>> = {
  'this-month': 'last-month',
  'this-quarter': 'last-quarter',
  'this-year': 'last-year',
};

/** The period before A; All time (which cannot step) gives Last month. */
function periodBefore(a: ReportPeriod, ctx: ReportPeriodContext): ReportPeriod {
  if (!canStepReportPeriod(a)) return rolling('last-month');
  const before = a.kind === 'rolling' ? ROLLING_BEFORE[a.preset] : undefined;
  return before === undefined ? stepReportPeriod(a, -1, ctx) : rolling(before);
}

/**
 * A is the stored side, else the filter's period (This month for All time); B is the stored side,
 * else the period before A. Books: A Business, B Home.
 */
export function compareDefaults(
  view: CompareSettings,
  filterPeriod: ReportPeriod,
  ctx: ReportPeriodContext,
): CompareSides {
  const periodA =
    view.periodA ?? (canStepReportPeriod(filterPeriod) ? filterPeriod : rolling('this-month'));
  return {
    periodA,
    periodB: view.periodB ?? periodBefore(periodA, ctx),
    bookA: view.bookA ?? 'business',
    bookB: view.bookB ?? 'home',
  };
}

/** With no Business Book there is nothing to compare Books with: Periods only (the stored kind is kept). */
export function compareKindShown(
  view: Pick<ReportViewSettings, 'compareKind'>,
  books: readonly Pick<Book, 'kind'>[],
): CompareKind {
  return hasBusinessBook(books) ? view.compareKind : 'periods';
}

/** True when both sides name the same Books ("Business" and the one Business Book are the same). */
export function sameCompareBooks(
  a: ReportBookPick,
  b: ReportBookPick,
  books: readonly Book[],
): boolean {
  const idsA = reportBookIds([a], books);
  const idsB = reportBookIds([b], books);
  if (idsA === null || idsB === null) return idsA === idsB;
  return idsA.length === idsB.length && idsA.every((id) => idsB.includes(id));
}

export type CompareLineName = (typeof TOTAL_LINES)[number]['line'];

export interface CompareLine {
  readonly line: CompareLineName;
  readonly a: TotalAmount;
  readonly b: TotalAmount;
  /** A minus B; too large stays too large (D38). */
  readonly difference: TotalAmount;
}

export interface CompareBlock {
  readonly currency: CurrencyCode;
  readonly lines: readonly CompareLine[];
}

/** One block per currency on either side (A to Z); a side with none reads as zero. Never mixed. */
export function compareBlocks(
  a: readonly ReportTotals[],
  b: readonly ReportTotals[],
  taxOn: boolean,
): CompareBlock[] {
  const currencies = [...new Set([...a, ...b].map((t) => t.currency))].sort(compareCurrencyCodes);
  return currencies.map((currency) => {
    const sideA = a.find((t) => t.currency === currency);
    const sideB = b.find((t) => t.currency === currency);
    const zero = zeroTotals(currency);
    const lines = TOTAL_LINES.filter((l) => taxOn || !l.tax).map(({ line, field }) => {
      const x = (sideA ?? zero)[field];
      const y = (sideB ?? zero)[field];
      return { line, a: x, b: y, difference: addTotalAmounts(x, negateTotal(y)) };
    });
    return { currency, lines };
  });
}

/** Swap for Period vs period: the shown B is stored as A and the shown A as B. */
export function swappedPeriods(view: ReportViewSettings, shown: CompareSides): ReportViewSettings {
  return { ...view, periodA: shown.periodB, periodB: shown.periodA };
}

/** Swap for Book vs Book (D45): the same action on the Book sides. */
export function swappedBooks(view: ReportViewSettings, shown: CompareSides): ReportViewSettings {
  return { ...view, bookA: shown.bookB, bookB: shown.bookA };
}
