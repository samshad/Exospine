import {
  type BenchmarkRow,
  type Book,
  type BookScope,
  type Category,
  type CategoryId,
  type CategoryKind,
  type CategoryMonths,
  type CivilDate,
  type CurrencyCode,
  categoryTiles,
  colourPicker,
  isTooLarge,
  type LookBack,
  type TotalAmount,
} from '@/domain';
import type { LoadState } from '@/shared/lib/load-status';
import { biggestSlice, sharePercentText } from '@/shared/lib/share-texts';

import type { CategoryDetailView } from './category-detail';
import { shareSlices, type ShareSlice, wholeMinor } from './category-slices';
import type { CategoryHistoryKind, ShareChartKind } from './category-report-data';
import {
  aboveText,
  averagePerMonth,
  BIGGEST_TILE_TEXT,
  changeText,
  MOST_ABOVE_TILE_TEXT,
  NO_AVERAGE_TEXT,
  NONE_TEXT,
  totalTileTitle,
} from './category-texts';

export type { ShareSlice };

export interface TileText {
  readonly title: string;
  readonly value: string;
  readonly detail: string | null;
  /** A key figure (Net, Net tax): its value is bold. */
  readonly strong?: boolean;
}

export interface BenchmarkItem {
  readonly key: string;
  readonly name: string;
  readonly colour: string;
  readonly currentText: string;
  readonly change: string;
  readonly averageText: string;
  /** Bar lengths, 0 to 100, on one scale for the whole list. */
  readonly currentWidth: number;
  readonly averageWidth: number;
  /** A row with no money this month: folded away by default. */
  readonly zero: boolean;
  /** The Subcategory parts (largest first); money on the main Category itself is a part named after it. */
  readonly parts: readonly { key: string; name: string; amountText: string }[];
  /** The Entries list of this Category, month and currency. */
  readonly href: string;
}

export interface CategoryView {
  readonly tooLarge: boolean;
  readonly tiles: readonly TileText[];
  readonly slices: readonly ShareSlice[];
  readonly total: string;
  readonly items: readonly BenchmarkItem[];
}

/** "avg $300.00/mo", "No prior average", or "Too large to show" alone (rule 18). */
const averageText = (
  average: TotalAmount | null,
  amountText: (amount: TotalAmount) => string,
): string => {
  if (average === null) return NO_AVERAGE_TEXT;
  return isTooLarge(average) ? amountText(average) : averagePerMonth(amountText(average));
};

/** The highlighted part's readout; with none highlighted, the biggest part (D3). Null with no parts. */
export function shareReadout(
  slices: readonly ShareSlice[],
  key: string | null,
): { title: string; lines: { label: string; value: string }[] } | null {
  const shown = slices.find((slice) => slice.key === key) ?? biggestSlice(slices);
  if (shown === null) return null;
  return {
    title: shown.name,
    lines: [{ label: shown.amountText, value: sharePercentText(shown.percent, shown.value > 0) }],
  };
}

/** What the Category screen shows and does: the Container's result. */
export interface CategoryReportData extends LoadState {
  readonly kind: CategoryKind;
  readonly lookBack: LookBack;
  readonly month: CivilDate;
  readonly books: readonly Book[];
  readonly scope: BookScope;
  readonly chart: ShareChartKind;
  /** No row of the kind in the window: the empty state. */
  readonly empty: boolean;
  /** Null until every read is in. */
  readonly view: CategoryView | null;
  readonly activeKey: string | null;
  /** The currency shown; the picker lists `currencies` only when there are two or more. */
  readonly currency: CurrencyCode | null;
  readonly currencies: readonly CurrencyCode[];
  /** The open Category's key (a Benchmarks row's key); null for none. */
  readonly selected: string | null;
  readonly detail: CategoryDetailView | null;
  readonly history: CategoryHistoryKind;
  readonly onCurrency: (currency: CurrencyCode) => void;
  readonly onHistory: (history: CategoryHistoryKind) => void;
  /** Tap, click, Enter or Space on a chart part (null: Escape clears). */
  readonly onSelect: (index: number | null) => void;
  /** Tap on a Benchmarks row: opens the Category, or closes it when it is the open one. */
  readonly onToggle: (key: string) => void;
  /** The Entries links set the top bar to the report's Book first. */
  readonly onInspect: () => void;
  readonly download: () => void;
  readonly onKind: (kind: CategoryKind) => void;
  readonly onLookBack: (lookBack: LookBack) => void;
  readonly onChart: (chart: ShareChartKind) => void;
  readonly onActive: (index: number | null) => void;
  readonly previousMonth: () => void;
  readonly nextMonth: () => void;
  readonly pickMonth: (month: CivilDate) => void;
  readonly switchBook: (scope: BookScope) => void;
}

/** The tiles, the share parts and the Benchmarks rows of one month, as text and numbers. */
export function categoryView(input: {
  rows: readonly BenchmarkRow[];
  months: CategoryMonths;
  month: CivilDate;
  kind: CategoryKind;
  amountText: (amount: TotalAmount) => string;
  entriesHref: (id: CategoryId) => string;
}): CategoryView {
  const { rows, months, month, kind, amountText, entriesHref } = input;
  const tiles = categoryTiles(rows, months, month);
  const tooLarge =
    isTooLarge(tiles.total) ||
    rows.some(
      (row) => isTooLarge(row.current) || (row.average !== null && isTooLarge(row.average)),
    );
  const pick = colourPicker();
  const colours = new Map<Category, string>(
    rows.map((row) => [row.category, pick(row.category.colour)]),
  );
  const scale = Math.max(
    1,
    ...rows.map((row) => Math.max(wholeMinor(row.current), wholeMinor(row.average))),
  );
  const width = (amount: TotalAmount | null) => (wholeMinor(amount) / scale) * 100;
  const items = rows.map((row): BenchmarkItem => ({
    key: row.category.id,
    name: row.category.name,
    colour: colours.get(row.category) ?? 'currentColor',
    currentText: amountText(row.current),
    change: changeText(row.change),
    averageText: averageText(row.average, amountText),
    currentWidth: width(row.current),
    averageWidth: width(row.average),
    zero: row.current === 0,
    parts: row.subcategories.map(({ category, amount }) => ({
      key: category.id,
      name: category.name,
      amountText: amountText(amount),
    })),
    href: entriesHref(row.category.id),
  }));
  const { biggest, mostAbove } = tiles;
  return {
    tooLarge,
    total: amountText(tiles.total),
    slices: shareSlices({ rows, colours, tooLarge, amountText }),
    items,
    tiles: [
      { title: totalTileTitle(kind, month), value: amountText(tiles.total), detail: null },
      {
        title: BIGGEST_TILE_TEXT,
        value: biggest === null ? NONE_TEXT : biggest.category.name,
        detail: biggest === null ? null : amountText(biggest.current),
      },
      {
        title: MOST_ABOVE_TILE_TEXT,
        value:
          mostAbove === null
            ? NONE_TEXT
            : aboveText(mostAbove.row.category.name, amountText(mostAbove.above)),
        detail: null,
      },
    ],
  };
}
