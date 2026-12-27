import {
  compareMoneyMoved,
  formatCount,
  isTooLarge,
  type TaxPeriodBlock,
  type TotalAmount,
} from '@/domain';

import { breakdownLabel, type BreakdownNames, isDeletedRow } from './breakdown-view';
import { NET_TAX_TEXT, TAX_COLLECTED_TEXT, TAX_PAID_TEXT } from './custom-report-texts';
import type { FigureRow } from './report-figures';
import {
  ENTRIES_TEXT,
  EXPENSE_BREAKDOWN_TEXT,
  EXPENSES_PRE_TAX_TEXT,
  INCOME_BREAKDOWN_TEXT,
  NON_TAXED_INCOME_TEXT,
  TAXED_INCOME_TEXT,
  TOTAL_EXPENSES_TEXT,
  TOTAL_INCOME_TEXT,
} from './tax-report-texts';

/** What `breakdownLabel` needs on the Tax Report: it names no Account, and only Main categories. */
export const taxBreakdownNames = (
  categories: BreakdownNames['categories'],
  books: BreakdownNames['books'],
  marks: BreakdownNames['marks'],
): BreakdownNames => ({
  categories,
  books,
  marks,
  accounts: [],
  groupBy: 'main-category',
});

type Format = (amount: TotalAmount) => string;
type CategoryFigures = TaxPeriodBlock['categories'][number];
type Part = 'taxedIncome' | 'nonTaxedIncome' | 'expensesPreTax' | 'taxPaid';

export const BOOK_COLUMNS = [ENTRIES_TEXT, TAX_COLLECTED_TEXT, TAX_PAID_TEXT, NET_TAX_TEXT];

/** "By Book" (story 40): Home has no net tax, as it is never filed. */
export function byBookRows(
  { books }: TaxPeriodBlock,
  names: BreakdownNames,
  format: Format,
): FigureRow[] {
  return books.map(({ bookId, count, taxCollected, taxPaid, netTax }) => ({
    key: bookId,
    label: breakdownLabel({ kind: 'book', id: bookId }, names),
    figures: [
      { term: ENTRIES_TEXT, value: formatCount(count, names.marks) },
      { term: TAX_COLLECTED_TEXT, value: format(taxCollected) },
      { term: TAX_PAID_TEXT, value: format(taxPaid) },
      ...(netTax === null ? [] : [{ term: NET_TAX_TEXT, value: format(netTax), strong: true }]),
    ],
  }));
}

/** Money moved by a row's parts; a too-large part counts as the most. */
const moved = (amounts: readonly TotalAmount[]): number =>
  amounts.reduce<number>(
    (sum, amount) => sum + (isTooLarge(amount) ? Number.POSITIVE_INFINITY : Math.abs(amount)),
    0,
  );

/**
 * The Categories under one side, each with only its parts that are not zero, in the Breakdown view's
 * order: most money moved first, ties A to Z, "No category" and "Deleted category" last.
 */
function categoryRows(
  categories: readonly CategoryFigures[],
  parts: readonly (readonly [Part, string])[],
  names: BreakdownNames,
  format: Format,
): FigureRow[] {
  return categories
    .map((row) => {
      const key = { kind: 'category', id: row.categoryId } as const;
      const shown = parts.filter(([part]) => row[part] !== 0);
      return {
        key: row.categoryId ?? '',
        label: breakdownLabel(key, names),
        figures: shown.map(([part, term]) => ({ term, value: format(row[part]) })),
        last: row.categoryId === null || isDeletedRow(key, names),
        moved: moved(shown.map(([part]) => row[part])),
      };
    })
    .filter((row) => row.figures.length > 0)
    .sort(compareMoneyMoved)
    .map(({ key, label, figures }) => ({ key, label, figures }));
}

/** The income and the expense breakdown (story 42), with Category rows while the switch is on. */
export function breakdownRows(
  { figures, categories }: TaxPeriodBlock,
  names: BreakdownNames,
  format: Format,
  categoriesOn: boolean,
): FigureRow[] {
  const side = (
    label: string,
    parts: readonly (readonly [Part, string])[],
    total: readonly [string, TotalAmount],
  ): FigureRow => ({
    key: label,
    label,
    figures: [
      ...parts.map(([part, term]) => ({ term, value: format(figures[part]) })),
      { term: total[0], value: format(total[1]), strong: true },
    ],
    ...(categoriesOn ? { children: categoryRows(categories, parts, names, format) } : {}),
  });
  return [
    side(
      INCOME_BREAKDOWN_TEXT,
      [
        ['taxedIncome', TAXED_INCOME_TEXT],
        ['nonTaxedIncome', NON_TAXED_INCOME_TEXT],
      ],
      [TOTAL_INCOME_TEXT, figures.totalIncome],
    ),
    side(
      EXPENSE_BREAKDOWN_TEXT,
      [
        ['expensesPreTax', EXPENSES_PRE_TAX_TEXT],
        ['taxPaid', TAX_PAID_TEXT],
      ],
      [TOTAL_EXPENSES_TEXT, figures.totalExpenses],
    ),
  ];
}
