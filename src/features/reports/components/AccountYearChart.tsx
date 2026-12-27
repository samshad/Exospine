import { BarChart, ChartReadout, INCOME_COLOUR, LineChart } from '@/components/domain/charts';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useId } from 'react';

import type { AccountYearData, YearStatsText } from '../model/account-year-data';
import {
  ANNUAL_CURVE_TEXT,
  CHART_OPTIONS,
  CURVE_TEXT,
  TRAJECTORY_TEXT,
  YEAR_HIGH_TEXT,
  YEAR_LOW_TEXT,
} from '../model/account-year-texts';
import { CHART_SWITCH_LABEL } from '../model/report-texts';

const CHART_HEIGHT = 240;

function Stat({ title, lines }: { title: string; lines: readonly string[] }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-md border px-3 py-2">
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      {lines.map((line) => (
        <p key={line} className="text-sm font-medium tabular-nums">
          {line}
        </p>
      ))}
    </div>
  );
}

/** The four stats: a 2 × 2 grid on a narrow screen. Names the chart for screen readers (`id`). */
export function AccountYearStats({ stats, id }: { stats: YearStatsText; id: string }) {
  return (
    <div id={id} className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Stat title={stats.opened} lines={[]} />
      <Stat title={stats.ytd} lines={[]} />
      {stats.low !== null && (
        <Stat title={YEAR_LOW_TEXT} lines={[stats.low.month, stats.low.amount]} />
      )}
      {stats.high !== null && (
        <Stat title={YEAR_HIGH_TEXT} lines={[stats.high.month, stats.high.amount]} />
      )}
    </div>
  );
}

/** The chart card: heading and subtitle, the chart switch (wraps under the subtitle), readout, chart, high and low lines. */
export function AccountYearChart({
  data,
  stats,
  describedBy,
}: {
  data: AccountYearData;
  stats: YearStatsText;
  describedBy: string;
}) {
  const { chart } = data;
  const name = data.chartKind === 'curve' ? CURVE_TEXT : TRAJECTORY_TEXT;
  const frame = {
    axis: chart.axis,
    activeIndex: data.activeIndex,
    onActive: data.onActive,
    name,
    height: CHART_HEIGHT,
    legend: false,
    series: [{ key: data.chartKind, label: name, colour: INCOME_COLOUR, points: chart.points }],
  };
  const lines = [stats.highLine, stats.lowLine].filter((line): line is string => line !== null);
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex flex-col gap-1">
          <h3 id={headingId} className="text-base font-medium">
            {ANNUAL_CURVE_TEXT}
          </h3>
          <p className="text-sm text-muted-foreground">{stats.subtitle}</p>
        </div>
        <SegmentedControl
          label={CHART_SWITCH_LABEL}
          options={CHART_OPTIONS}
          value={data.chartKind}
          onChange={data.onChart}
        />
      </div>
      <ChartReadout readout={chart.readout(data.activeIndex)} />
      <figure aria-describedby={describedBy} className="m-0">
        {data.chartKind === 'curve' ? <LineChart {...frame} /> : <BarChart {...frame} />}
      </figure>
      {lines.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
