import {
  averageOf,
  type Budget,
  bySortOrder,
  type Category,
  type CategoryId,
  categoriesInScope,
  completedTotals,
  type PeriodRow,
  type TotalAmount,
} from '@/domain';

/** The Watch categories texts (plan §6, §10 items 7, 11). */
export const WATCH_TITLE = 'Watch categories';
export const WATCHED_CARD_TITLE = 'Watched categories';
export const WATCH_CLEAR_TEXT = 'Clear';
export const WATCH_DONE_TEXT = 'Done';
export const WATCH_CLOSE_TEXT = 'Close';
export const NO_AVERAGE_TEXT = '\u2013';
const AVERAGE_PREFIX = { expense: 'avg spent', income: 'avg earned' } as const;

/** The header button: with the number of Categories watched, when any. */
export const watchButtonText = (count: number): string =>
  count === 0 ? WATCH_TITLE : `${WATCH_TITLE} (${String(count)})`;

/** One watched Category's rows, as `periodRows` gives them for its own slice (newest first). */
export interface WatchedLine {
  readonly category: Category;
  readonly rows: readonly PeriodRow[];
}

/** One line of the watched card, as text: the Category's name and its average. */
export interface WatchedRow {
  readonly key: CategoryId;
  readonly name: string;
  readonly average: string;
}

/** What the History header, the trend and the watched card need (stories 105, 106). */
export interface WatchData {
  readonly count: number;
  readonly lines: readonly WatchedLine[];
  /** The watched card's lines, already as text. */
  readonly cardRows: readonly WatchedRow[];
  /** The Categories the dialog offers and the ones ticked now. */
  readonly options: readonly Category[];
  /** What the dialog's search looks through: the options and their open Subcategories. */
  readonly searchList: readonly Category[];
  readonly watched: readonly CategoryId[];
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly save: (ids: readonly CategoryId[]) => void;
}

/**
 * The main Categories of the Budget's Side in its scope for the dialog, in `bySortOrder`; an archived
 * one only while watched. Subcategories are counted inside their main Category (`sub: 'all'`).
 */
export function watchOptions(
  budget: Budget,
  categories: readonly Category[],
  watched: readonly CategoryId[],
): Category[] {
  return categoriesInScope(budget, categories)
    .filter(
      (category) =>
        category.parentId === null && (!category.isArchived || watched.includes(category.id)),
    )
    .toSorted(bySortOrder);
}

/** The options and their Subcategories that are not archived, so the search finds nothing else. */
export function watchSearchList(
  options: readonly Category[],
  categories: readonly Category[],
): Category[] {
  const listed = new Set(options.map((category) => category.id));
  return [
    ...options,
    ...categories.filter(
      (category) =>
        category.parentId !== null && listed.has(category.parentId) && !category.isArchived,
    ),
  ];
}

/** "avg spent $12.00" or "avg earned $12.00"; the dash when no period has finished (§10 item 11). */
export function averageText(
  budget: Budget,
  rows: readonly PeriodRow[],
  amountText: (amount: TotalAmount) => string,
): string {
  const average = averageOf(completedTotals(rows));
  return `${AVERAGE_PREFIX[budget.side]} ${average === null ? NO_AVERAGE_TEXT : amountText(average)}`;
}

/** The watched card's lines as text, in the order watched. */
export function watchedRows(
  budget: Budget,
  lines: readonly WatchedLine[],
  amountText: (amount: TotalAmount) => string,
): WatchedRow[] {
  return lines.map((line) => ({
    key: line.category.id,
    name: line.category.name,
    average: averageText(budget, line.rows, amountText),
  }));
}
