import {
  addMonths,
  type BenchmarkRow,
  type CategoryKind,
  type CategoryMonths,
  type CivilDate,
  formatMonthYear,
  formatShortMonth,
  isTooLarge,
  type LookBack,
  type TotalAmount,
} from '@/domain';
import { sharePercentText } from '@/shared/lib/share-texts';

import { wholeMinor } from './category-slices';
import {
  AVERAGE_TEXT,
  averageReference,
  CURRENT_TEXT,
  detailSummary,
  NO_AVERAGE_TEXT,
} from './category-texts';

/** The Monthly History chart as numbers and text: the look-back months, then the chosen month. */
export interface CategoryHistory {
  readonly axis: {
    readonly labels: readonly string[];
    readonly ticks: (value: number) => string;
    readonly names: readonly string[];
  };
  readonly points: readonly (number | null)[];
  /** The "Average <amount>" line; null with no average (or a too-large one). */
  readonly reference: { label: string; value: number } | null;
  /** The highlighted month, else the chosen month (D3). */
  readonly readout: (index: number | null) => {
    title: string;
    lines: { label: string; value: string }[];
  };
}

/** The detail card of the selected Category. */
export interface CategoryDetailView {
  readonly key: string;
  readonly name: string;
  readonly summary: string;
  readonly href: string;
  readonly parts: readonly { key: string; name: string; amountText: string }[];
  readonly history: CategoryHistory;
}

/** The selected Category's card: its amount and share, its months against the average, its parts. */
export function categoryDetail(input: {
  row: BenchmarkRow;
  item: Pick<CategoryDetailView, 'parts' | 'href'> & { name: string };
  months: CategoryMonths;
  month: CivilDate;
  lookBack: LookBack;
  kind: CategoryKind;
  amountText: (amount: TotalAmount) => string;
  shortText: (minor: number) => string;
}): CategoryDetailView {
  const { row, item, months, month, lookBack, kind, amountText, shortText } = input;
  const shown = Array.from({ length: lookBack + 1 }, (_, i) => addMonths(month, i - lookBack));
  const totals = shown.map((m) => months.get(m)?.get(row.category)?.total ?? 0);
  const { average } = row;
  const mon = formatShortMonth(month);
  return {
    key: row.category.id,
    name: item.name,
    summary: detailSummary(
      amountText(row.current),
      mon,
      sharePercentText(row.percent, wholeMinor(row.current) > 0),
      kind,
    ),
    href: item.href,
    parts: item.parts,
    history: {
      axis: {
        labels: shown.map((m) => formatShortMonth(m)),
        ticks: shortText,
        names: shown.map((m, i) => `${formatMonthYear(m)}, ${amountText(totals[i] ?? 0)}`),
      },
      points: totals.map((total) => (isTooLarge(total) ? null : total)),
      reference:
        average === null || isTooLarge(average)
          ? null
          : { label: averageReference(amountText(average)), value: average },
      readout: (index) => {
        const at = index ?? shown.length - 1;
        return {
          title: formatMonthYear(shown[at] ?? month),
          lines: [
            { label: CURRENT_TEXT, value: amountText(totals[at] ?? 0) },
            {
              label: AVERAGE_TEXT,
              value: average === null ? NO_AVERAGE_TEXT : amountText(average),
            },
          ],
        };
      },
    },
  };
}
