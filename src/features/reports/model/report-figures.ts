import type { CompareLineName, ReportTotals, TotalAmount } from '@/domain';
import { INCOME_TEXT } from '@/shared/lib/common-texts';

import type { TileText } from './category-view';
import {
  EXPENSE_TILE_TEXT,
  NET_TAX_TEXT,
  NET_TILE_TEXT,
  TAX_COLLECTED_TEXT,
  TAX_PAID_TEXT,
} from './custom-report-texts';

/** One row of labelled figures, as `ReportFigureRows` draws it; `children` are the rows nested under it. */
export interface FigureRow {
  readonly key: string;
  readonly label: string;
  readonly figures: readonly { term: string; value: string; strong?: boolean | undefined }[];
  readonly children?: readonly FigureRow[];
}

/** The title of each of the six figures: tiles, Breakdown and Compare rows, Trend's readout and table. */
export const LINE_TITLES: Record<CompareLineName, string> = {
  income: INCOME_TEXT,
  expense: EXPENSE_TILE_TEXT,
  net: NET_TILE_TEXT,
  'tax-collected': TAX_COLLECTED_TEXT,
  'tax-paid': TAX_PAID_TEXT,
  'net-tax': NET_TAX_TEXT,
};

/** The figures of one currency in their one order: money first, then the tax ones while Tax is on; Net and Net tax strong. */
export function reportFigures(
  totals: ReportTotals,
  taxOn: boolean,
  format: (amount: TotalAmount) => string,
): readonly TileText[] {
  const figure = (title: string, amount: TotalAmount, strong?: true): TileText => ({
    title,
    value: format(amount),
    detail: null,
    ...(strong === undefined ? {} : { strong }),
  });
  return [
    figure(LINE_TITLES.income, totals.income),
    figure(LINE_TITLES.expense, totals.expense),
    figure(LINE_TITLES.net, totals.net, true),
    ...(taxOn
      ? [
          figure(LINE_TITLES['tax-collected'], totals.taxCollected),
          figure(LINE_TITLES['tax-paid'], totals.taxPaid),
          figure(LINE_TITLES['net-tax'], totals.netTax, true),
        ]
      : []),
  ];
}
