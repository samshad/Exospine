import {
  anyTooLarge,
  type Book,
  type CompareBlock,
  type CompareKind,
  type CompareLineName,
  type CompareSides,
  type CurrencyCode,
  inRecentlyDeleted,
  type RecentlyDeletedItem,
  reportPeriodLabel,
  sameCompareBooks,
  type ReportBookPick,
  TOTAL_LINES,
  type TotalAmount,
  zeroTotals,
} from '@/domain';
import { DELETED_BOOK_TEXT } from '@/shared/lib/common-texts';

import { type FigureRow, reportFigures } from './report-figures';
import { ALL_BOOKS_CHOICE, bookOptions, normalisedPicks } from './report-panel';
import {
  BOOK_IGNORED_TEXT,
  deletedSideText,
  DIFFERENCE_TEXT,
  PERIOD_IGNORED_TEXT,
  SAME_BOOKS_TEXT,
  SIDE_A_TEXT,
  SIDE_B_TEXT,
} from './report-view-texts';

export interface CompareBookOption {
  readonly value: ReportBookPick;
  readonly label: string;
  readonly group?: string;
}

/** One side of Book vs Book as the select shows it. */
export interface CompareBookSide {
  /** The pick as the rows show it: with one Business Book, "business" is that Book. */
  readonly value: ReportBookPick;
  readonly options: readonly CompareBookOption[];
  readonly label: string;
}

/** What the Compare controls and figures need (rule 14). */
export interface CompareData {
  /** The kind in force: Period vs period while no Business Book exists. */
  readonly kind: CompareKind;
  /** Both kinds are open to the person (a Business Book exists). */
  readonly kindChoice: boolean;
  readonly sides: CompareSides;
  readonly bookSides: { readonly a: CompareBookSide; readonly b: CompareBookSide };
  /** The side names the figures carry: a period or a Book. */
  readonly names: { readonly a: string; readonly b: string };
  readonly notes: readonly string[];
  readonly blocks: readonly CompareBlock[];
  /** A figure is too large to show: the tiles are hidden here, so Compare shows the one notice. */
  readonly tooLarge: boolean;
}

/** The Book rows a side offers: the filter's rows without "All books". */
export function compareBookOptions(books: readonly Book[]): CompareBookOption[] {
  return bookOptions(books).flatMap((option) =>
    option.value === ALL_BOOKS_CHOICE
      ? []
      : [
          option.group === undefined
            ? { value: option.value, label: option.label }
            : { value: option.value, label: option.label, group: option.group },
        ],
  );
}

/** One Book side: its rows, plus "Deleted book" when the stored Book is gone (it matches nothing). */
export function compareBookSide(pick: ReportBookPick, books: readonly Book[]): CompareBookSide {
  const value = normalisedPicks([pick], books)[0] ?? pick;
  const rows = compareBookOptions(books);
  const known = rows.find((option) => option.value === value);
  const label = known?.label ?? DELETED_BOOK_TEXT;
  return { value, label, options: known === undefined ? [...rows, { value, label }] : rows };
}

/** The line for a side whose Book was deleted; none for Home, Business or a Book that exists. */
function deletedSideNote(
  side: string,
  pick: ReportBookPick,
  books: readonly Book[],
  bin: readonly RecentlyDeletedItem[],
): string[] {
  if (pick === 'home' || pick === 'business' || books.some((book) => book.id === pick)) return [];
  return [deletedSideText(side, inRecentlyDeleted(bin, 'book', pick))];
}

/**
 * The lines under the sides: which filter Compare replaces, a note for two equal sides, and one for
 * each side whose Book was deleted.
 */
export function compareNotes(
  kind: CompareKind,
  sides: CompareSides,
  books: readonly Book[],
  /** Recently Deleted; undefined until it is read, and then no line guesses about a restore. */
  bin?: readonly RecentlyDeletedItem[],
): readonly string[] {
  if (kind === 'periods') return [PERIOD_IGNORED_TEXT];
  return [
    BOOK_IGNORED_TEXT,
    ...(sameCompareBooks(sides.bookA, sides.bookB, books) ? [SAME_BOOKS_TEXT] : []),
    ...(bin === undefined
      ? []
      : [
          ...deletedSideNote(SIDE_A_TEXT, sides.bookA, books, bin),
          ...deletedSideNote(SIDE_B_TEXT, sides.bookB, books, bin),
        ]),
  ];
}

/** A figure of any currency is too large to show (the difference of a too-large side is too large). */
export const compareTooLarge = (blocks: readonly CompareBlock[]): boolean =>
  anyTooLarge(blocks.flatMap((block) => block.lines.flatMap((l) => [l.a, l.b, l.difference])));

/** The names of two Period sides. */
export const periodNames = (sides: CompareSides): { a: string; b: string } => ({
  a: reportPeriodLabel(sides.periodA),
  b: reportPeriodLabel(sides.periodB),
});

/**
 * One row per line of a currency's block: A, B and the signed Difference (A minus B). Each line's
 * title is found by its name: `reportFigures` with Tax on gives all six in the `TOTAL_LINES` order.
 */
export function compareRows(
  block: CompareBlock,
  names: { readonly a: string; readonly b: string },
  format: (amount: TotalAmount, currency: CurrencyCode, signed: boolean) => string,
): FigureRow[] {
  const titles = reportFigures(zeroTotals(block.currency), true, () => '');
  const titleOf = (name: CompareLineName) =>
    titles[TOTAL_LINES.findIndex((line) => line.line === name)]?.title ?? name;
  return block.lines.map((line) => ({
    key: line.line,
    label: titleOf(line.line),
    figures: [
      { term: `${SIDE_A_TEXT}: ${names.a}`, value: format(line.a, block.currency, false) },
      { term: `${SIDE_B_TEXT}: ${names.b}`, value: format(line.b, block.currency, false) },
      {
        term: DIFFERENCE_TEXT,
        value: format(line.difference, block.currency, true),
        strong: true,
      },
    ],
  }));
}
