import {
  type ChartSlice,
  ChartReadout,
  DonutChart,
  OTHER_SLICE_COLOUR,
  ShareBars,
  StripChart,
  TreemapChart,
} from '@/components/domain/charts';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useId } from 'react';

import type { ShareChartKind } from '../model/category-report-data';
import { pieCentreText, SHARE_CHART_OPTIONS, shareTitle } from '../model/category-texts';
import { type CategoryReportData, shareReadout } from '../model/category-view';
import { CHART_SWITCH_LABEL } from '../model/report-texts';

/** "Where the money goes": the chart switch, the readout and the share chart of the month's parts. */
export function ShareCard({
  data,
  slices,
  total,
}: {
  data: CategoryReportData;
  slices: NonNullable<CategoryReportData['view']>['slices'];
  total: string;
}) {
  const headingId = useId();
  const title = shareTitle(data.kind);
  const drawn: ChartSlice[] = slices.map((slice) => ({
    key: slice.key,
    label: slice.label,
    name: slice.name,
    value: slice.value,
    colour: slice.other ? OTHER_SLICE_COLOUR : slice.colour,
    amountText: slice.amountText,
    percent: slice.percent,
  }));
  const props = {
    slices: drawn,
    activeKey: data.activeKey,
    onActive: data.onActive,
    select: { key: data.selected, onSelect: data.onSelect },
    name: title,
  };
  const charts: Record<ShareChartKind, React.ReactNode> = {
    strip: <StripChart {...props} />,
    boxes: <TreemapChart {...props} />,
    pie: (
      <DonutChart
        {...props}
        centre={
          <div className="text-center">
            <p className="text-xs text-muted-foreground">{pieCentreText(data.kind)}</p>
            <p className="text-sm font-medium tabular-nums">{total}</p>
          </div>
        }
      />
    ),
    bars: <ShareBars {...props} />,
  };
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h3 id={headingId} className="text-base font-medium">
          {title}
        </h3>
        <SegmentedControl
          label={CHART_SWITCH_LABEL}
          options={SHARE_CHART_OPTIONS}
          value={data.chart}
          onChange={data.onChart}
        />
      </div>
      <ChartReadout readout={shareReadout(slices, data.activeKey)} />
      {charts[data.chart]}
    </section>
  );
}
