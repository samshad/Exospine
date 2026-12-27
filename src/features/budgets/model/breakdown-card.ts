import {
  argbToCss,
  type Budget,
  type BudgetBreakdown,
  type BudgetBreakdownRow,
  type BreakdownEmpty,
  type BreakdownSlice,
  type BreakdownGrouping,
  colourPicker,
  isTooLarge,
  type MinorUnits,
  type TotalAmount,
} from '@/domain';
import type { LoadState } from '@/shared/lib/load-status';
import { biggestSlice, sharePercentText, sliceNameText } from '@/shared/lib/share-texts';

import { spentLabel } from './budget-detail-data';
import {
  BREAKDOWN_TITLE,
  breakdownColumns,
  entriesText,
  GROUP_BY_CATEGORY_TEXT,
  HIDE_EMPTY_TEXT,
  limitText,
  shareOfText,
  showEmptyText,
  SHOW_SUBCATEGORIES_TEXT,
} from './breakdown-text';
import type { ReadoutText } from './trajectory-text';

const isPositive = (amount: TotalAmount): boolean => typeof amount === 'number' && amount > 0;

export interface BreakdownRowModel {
  readonly key: string;
  readonly slice: BreakdownSlice;
  /** False for a row with no Entries: nothing to filter to. */
  readonly selectable: boolean;
  readonly name: string;
  readonly depth: 0 | 1;
  readonly colour: string;
  readonly entries: string;
  readonly amount: TotalAmount;
  /** "34% of spent"; null for a row with no Entries. */
  readonly share: string | null;
  /** "Limit $200.00 CAD"; null without a limit. */
  readonly limit: string | null;
  /** The row's name, amount and share as one text: the slice's accessible name. */
  readonly label: string;
}

export interface BreakdownCardModel {
  readonly title: string;
  readonly centreLabel: string;
  readonly total: TotalAmount;
  /** Any total too large to show: the card shows the notice, never a chart. */
  readonly tooLarge: boolean;
  /** One per main or Uncategorised row, in row order; the donut's slices. */
  readonly slices: readonly { key: string; label: string; value: number; colour: string }[];
  readonly rows: readonly BreakdownRowModel[];
  readonly table: {
    readonly columns: readonly string[];
    readonly rows: readonly { key: string; cells: readonly string[] }[];
  };
  readonly groupingToggle: { text: string; next: BreakdownGrouping };
  /** Null when no empty Category with a limit exists (story 98). */
  readonly emptyToggle: { text: string; next: BreakdownEmpty } | null;
}

/**
 * The readout of a row: its name, amount and share (from the table's cells). With no key it shows the
 * biggest part of the donut (D3).
 */
export function breakdownReadout(
  card: Pick<BreakdownCardModel, 'slices' | 'table'>,
  key: string | null,
): ReadoutText | null {
  const biggest = biggestSlice(card.slices);
  const shown = key ?? biggest?.key;
  const cells = card.table.rows.find((row) => row.key === shown)?.cells;
  const [name, amount, , share] = cells ?? [];
  if (name === undefined || amount === undefined || share === undefined) return null;
  const { columns } = card.table;
  return {
    title: name,
    lines: [
      { label: columns[1] ?? '', value: amount },
      { label: columns[3] ?? '', value: share },
    ],
  };
}

/** The Category filter picked on a breakdown row. */
export interface BreakdownPick {
  readonly rowKey: string;
  readonly name: string;
  readonly slice: BreakdownSlice;
}

export interface BreakdownFilter {
  readonly selected: BreakdownPick | null;
  /** A row picks it, or clears it when it is already picked; null clears. */
  readonly onSelect: (row: BreakdownRowModel | null) => void;
}

export interface BreakdownData extends LoadState {
  /** Null until every read is in. */
  readonly card: BreakdownCardModel | null;
  /** The highlighted slice's key; a highlight only, the list is not filtered by it. */
  readonly activeKey: string | null;
  /** A slice index (hover, focus, tap) or null. */
  readonly onActive: (index: number | null) => void;
  readonly onGrouping: () => void;
  readonly onEmpty: () => void;
}

interface CardInput {
  readonly budget: Budget;
  readonly breakdown: BudgetBreakdown;
  readonly grouping: BreakdownGrouping;
  readonly empty: BreakdownEmpty;
  readonly amountText: (amount: TotalAmount) => string;
}

/** Each main or Uncategorised row's colour: its own, else the next palette colour; a Subcategory takes its main row's. */
function colourOf(rows: readonly BudgetBreakdownRow[]): Map<string, string> {
  const colours = new Map<string, string>();
  const pick = colourPicker();
  let parent = 'currentColor';
  for (const row of rows) {
    if (row.depth === 0) {
      parent = pick(row.colour);
      colours.set(row.key, parent);
    } else {
      colours.set(row.key, row.colour === null ? parent : argbToCss(row.colour));
    }
  }
  return colours;
}

/** The Category breakdown card as text and numbers (stories 97, 98, 108; plan M3.2c §5 FC1). */
export function breakdownCard({
  budget,
  breakdown,
  grouping,
  empty,
  amountText,
}: CardInput): BreakdownCardModel {
  const { rows, total, emptyCount } = breakdown;
  const colours = colourOf(rows);
  const models = rows.map((row): BreakdownRowModel => {
    const share = sharePercentText(row.percent, isPositive(row.amount));
    return {
      key: row.key,
      slice: row.slice,
      selectable: row.entries > 0,
      name: row.name,
      depth: row.depth,
      colour: colours.get(row.key) ?? 'currentColor',
      entries: entriesText(row.entries),
      amount: row.amount,
      share: row.entries === 0 ? null : shareOfText(share, budget.side),
      limit: row.limit === null ? null : limitText(amountText(row.limit)),
      label: sliceNameText(row.name, amountText(row.amount), share),
    };
  });
  const tooLarge = isTooLarge(total) || rows.some((row) => isTooLarge(row.amount));
  const slices = tooLarge
    ? []
    : rows.flatMap((row, at) => {
        const model = models[at];
        return row.depth === 0 && model !== undefined && typeof row.amount === 'number'
          ? [
              {
                key: row.key,
                label: model.label,
                name: row.name,
                value: row.amount,
                colour: model.colour,
              },
            ]
          : [];
      });
  const amountColumn = spentLabel(budget.side);
  const limitCell = (limit: MinorUnits | null): string => (limit === null ? '' : amountText(limit));
  return {
    title: BREAKDOWN_TITLE,
    centreLabel: amountColumn,
    total,
    tooLarge,
    slices,
    rows: models,
    table: {
      columns: breakdownColumns(amountColumn),
      rows: rows.map((row) => ({
        key: row.key,
        cells: [
          row.name,
          amountText(row.amount),
          String(row.entries),
          sharePercentText(row.percent, isPositive(row.amount)),
          limitCell(row.limit),
        ],
      })),
    },
    groupingToggle:
      grouping === 'category'
        ? { text: SHOW_SUBCATEGORIES_TEXT, next: 'subcategories' }
        : { text: GROUP_BY_CATEGORY_TEXT, next: 'category' },
    emptyToggle:
      emptyCount === 0
        ? null
        : empty === 'hidden'
          ? { text: showEmptyText(emptyCount), next: 'shown' }
          : { text: HIDE_EMPTY_TEXT, next: 'hidden' },
  };
}
