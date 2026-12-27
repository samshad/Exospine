import { BarChart, ChartReadout, LineChart } from '@/components/domain/charts';
import { useState } from 'react';

import type { CategoryHistory } from '../model/category-detail';
import type { CategoryHistoryKind } from '../model/category-report-data';
import { HISTORY_TEXT } from '../model/category-texts';

const CHART_HEIGHT = 200;

/** The Category's months as bars or a line, its "Average" as a reference line and the readout above. */
export function CategoryHistoryChart({
  history,
  kind,
  colour,
}: {
  history: CategoryHistory;
  kind: CategoryHistoryKind;
  colour: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const frame = {
    axis: history.axis,
    reference: history.reference ?? undefined,
    activeIndex: active,
    onActive: setActive,
    name: HISTORY_TEXT,
    height: CHART_HEIGHT,
    legend: false,
    series: [{ key: kind, label: HISTORY_TEXT, colour, points: history.points }],
  };
  return (
    <div className="flex flex-col gap-2">
      <ChartReadout readout={history.readout(active)} />
      {kind === 'line' ? <LineChart {...frame} /> : <BarChart {...frame} />}
    </div>
  );
}
