import { ColourDot } from '@/components/domain/ColourDot';
import { ChartTable, DonutChart, INCOME_COLOUR, SPENDING_COLOUR } from '@/components/domain/charts';
import { useState } from 'react';

import type { TaxSplit } from '../model/tax-report-charts';

/** The first part in the primary colour, the second in the muted one (as Trend draws them). */
const colourOf = (index: number): string => (index === 0 ? INCOME_COLOUR : SPENDING_COLOUR);

/** A ring with its figures always as text under it (story 39); no ring where it would lie. */
function SplitChart({ split }: { split: TaxSplit }) {
  const [active, setActive] = useState<number | null>(null);
  const { title, parts, drawsRing, line, emptyText } = split;
  if (emptyText !== null) return <p className="text-sm text-muted-foreground">{emptyText}</p>;
  const slices = parts.map((part, index) => ({
    key: part.label,
    label: `${part.label}, ${part.amountText}`,
    value: part.value,
    colour: colourOf(index),
  }));
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg border p-3">
      {drawsRing && (
        <DonutChart
          slices={slices}
          activeKey={active === null ? null : (slices[active]?.key ?? null)}
          onActive={setActive}
          name={title}
          centre={<span className="text-sm font-medium">{title}</span>}
        />
      )}
      <ChartTable
        caption={title}
        columns={['', title]}
        rows={parts.map((part, index) => ({
          key: part.label,
          cells: [
            <span key={part.label} className="flex min-w-0 items-center gap-2">
              {drawsRing && <ColourDot colour={colourOf(index)} />}
              {part.label}
            </span>,
            part.amountText,
          ],
        }))}
        className="[&_tbody]:wrap-anywhere"
      />
      {line !== null && <p className="text-sm font-medium wrap-anywhere tabular-nums">{line}</p>}
    </div>
  );
}

/** One currency's charts, side by side where there is room. */
export function TaxSplitCharts({ splits }: { splits: readonly TaxSplit[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {splits.map((split) => (
        <SplitChart key={split.title} split={split} />
      ))}
    </div>
  );
}
