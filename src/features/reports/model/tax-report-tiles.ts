import {
  anyTooLarge,
  type Book,
  hasBusinessBook,
  isTooLarge,
  netAmountText,
  netTaxWord,
  type TaxBookPick,
  type TaxPeriodBlock,
  type TotalAmount,
} from '@/domain';

import type { TileText } from './category-view';
import { NET_TAX_TEXT, TAX_COLLECTED_TEXT, TAX_PAID_TEXT } from './custom-report-texts';
import type { FigureRow } from './report-figures';
import {
  COLLECTED_LESS_PAID_TEXT,
  HOME_TAX_COLLECTED_TEXT,
  HOME_TAX_PAID_TEXT,
  NOT_IN_RETURN_TEXT,
  NO_TAX_COLLECTED_TEXT,
  NO_TAX_PAID_TEXT,
  ON_BUSINESS_INCOME_TEXT,
  ON_BUSINESS_PURCHASES_TEXT,
} from './tax-report-texts';

type Format = (amount: TotalAmount) => string;

function netTile(netTax: TotalAmount, format: Format): TileText {
  const word = isTooLarge(netTax) ? null : netTaxWord(netTax);
  return {
    title: NET_TAX_TEXT,
    value: netAmountText(netTax, format),
    detail: word === null ? COLLECTED_LESS_PAID_TEXT : `${word} · ${COLLECTED_LESS_PAID_TEXT}`,
    strong: true,
  };
}

/** Which figures a section shows. */
export interface TaxSectionShape {
  /** The Business return; false with Home alone, which is never filed. */
  readonly showsReturn: boolean;
  /** The Home tax tiles (rule 17). */
  readonly showsHome: boolean;
}

export function taxSectionShape(pick: TaxBookPick | null, books: readonly Book[]): TaxSectionShape {
  return {
    showsReturn: pick !== 'home',
    showsHome: pick === 'home' || (pick === 'all' && hasBusinessBook(books)),
  };
}

function returnTiles({ figures }: TaxPeriodBlock, format: Format): TileText[] {
  const { taxCollected, taxPaid, netTax } = figures;
  return [
    {
      title: TAX_COLLECTED_TEXT,
      value: format(taxCollected),
      detail: taxCollected === 0 ? NO_TAX_COLLECTED_TEXT : ON_BUSINESS_INCOME_TEXT,
    },
    {
      title: TAX_PAID_TEXT,
      value: format(taxPaid),
      detail: taxPaid === 0 ? NO_TAX_PAID_TEXT : ON_BUSINESS_PURCHASES_TEXT,
    },
    netTile(netTax, format),
  ];
}

function homeTiles({ home }: TaxPeriodBlock, format: Format): TileText[] {
  if (home === null) return [];
  return [
    { title: HOME_TAX_PAID_TEXT, value: format(home.taxPaid), detail: NOT_IN_RETURN_TEXT },
    {
      title: HOME_TAX_COLLECTED_TEXT,
      value: format(home.taxCollected),
      detail: NOT_IN_RETURN_TEXT,
    },
  ];
}

export const LABEL_COLUMNS = [TAX_COLLECTED_TEXT, TAX_PAID_TEXT, NET_TAX_TEXT];

/** The "By tax" rows; a net tax keeps its sign, as no word beside it says which way it goes. */
export function labelRows({ labels }: TaxPeriodBlock, format: Format): FigureRow[] {
  return labels.map(({ label, taxCollected, taxPaid, netTax }) => ({
    key: label,
    label,
    figures: [
      { term: TAX_COLLECTED_TEXT, value: format(taxCollected) },
      { term: TAX_PAID_TEXT, value: format(taxPaid) },
      { term: NET_TAX_TEXT, value: format(netTax), strong: true },
    ],
  }));
}

/**
 * Whether any figure drawn from these blocks is past the largest total. Category figures count only
 * while their rows are on screen.
 */
export function taxFiguresTooLarge(
  blocks: readonly TaxPeriodBlock[],
  shape: TaxSectionShape,
  categoriesOn: boolean,
): boolean {
  return blocks.some(({ figures, home, labels, books, categories }) =>
    anyTooLarge([
      // The breakdowns draw these whatever the Book.
      figures.taxedIncome,
      figures.nonTaxedIncome,
      figures.totalIncome,
      figures.expensesPreTax,
      figures.totalExpenses,
      figures.taxPaid,
      ...(shape.showsReturn ? [figures.taxCollected, figures.netTax] : []),
      ...(shape.showsHome && home !== null ? [home.taxCollected, home.taxPaid] : []),
      ...labels.flatMap((row) => [row.taxCollected, row.taxPaid, row.netTax]),
      ...books.flatMap((row) => [row.taxCollected, row.taxPaid, row.netTax ?? row.taxPaid]),
      ...(categoriesOn
        ? categories.flatMap((row) => [
            row.taxedIncome,
            row.nonTaxedIncome,
            row.expensesPreTax,
            row.taxPaid,
          ])
        : []),
    ]),
  );
}

/** One currency's tax tiles. */
export function taxTiles(
  block: TaxPeriodBlock,
  shape: TaxSectionShape,
  format: Format,
): readonly TileText[] {
  return [
    ...(shape.showsReturn ? returnTiles(block, format) : []),
    ...(shape.showsHome ? homeTiles(block, format) : []),
  ];
}
