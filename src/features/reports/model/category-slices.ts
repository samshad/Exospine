import {
  type BenchmarkRow,
  type Category,
  isTooLarge,
  shareParts,
  type TotalAmount,
} from '@/domain';

import { sharePercentText, sliceNameText } from '@/shared/lib/share-texts';

import { OTHER_TEXT } from './category-texts';

/** One part of the share charts; `other` is the grey group of small Categories. */
export interface ShareSlice {
  readonly key: string;
  readonly name: string;
  readonly label: string;
  readonly value: number;
  readonly colour: string;
  readonly amountText: string;
  readonly percent: number;
  readonly other: boolean;
}

export const wholeMinor = (amount: TotalAmount | null): number =>
  amount === null || isTooLarge(amount) ? 0 : Math.max(amount, 0);

interface Input {
  rows: readonly BenchmarkRow[];
  colours: ReadonlyMap<Category, string>;
  tooLarge: boolean;
  amountText: (amount: TotalAmount) => string;
}

/** The share parts: named Categories and a grey "Other"; none when any figure is too large. */
export function shareSlices({ rows, colours, tooLarge, amountText }: Input): ShareSlice[] {
  if (tooLarge) return [];
  // Every ranked row, a share that rounds to 0% too: it adds to "Other", never drops out.
  // A row below 0 (Refunds are larger) has no part; the list under the chart holds it.
  const ranked = rows.filter((row) => wholeMinor(row.current) > 0);
  const parts = shareParts(
    ranked.map((row) => ({ key: row.category.id, amount: BigInt(wholeMinor(row.current)), row })),
  );
  const slices: ShareSlice[] = parts.named.map(({ row, amount }) => {
    const text = amountText(Number(amount));
    return {
      key: row.category.id,
      name: row.category.name,
      label: sliceNameText(
        row.category.name,
        text,
        sharePercentText(row.percent, Number(amount) > 0),
      ),
      value: Number(amount),
      colour: colours.get(row.category) ?? 'currentColor',
      amountText: text,
      percent: row.percent,
      other: false,
    };
  });
  if (parts.other !== null) {
    const text = amountText(Number(parts.other));
    const percent = ranked
      .filter((row) => !parts.named.some((part) => part.key === row.category.id))
      .reduce((sum, row) => sum + row.percent, 0);
    slices.push({
      key: 'other',
      name: OTHER_TEXT,
      label: sliceNameText(OTHER_TEXT, text, sharePercentText(percent, parts.other > 0)),
      value: Number(parts.other),
      colour: 'currentColor',
      amountText: text,
      percent,
      other: true,
    });
  }
  return slices;
}
