import { BarChart, ChartReadout, ChartTable, LineChart } from '@/components/domain/charts';
import { CHART_TYPE_OPTIONS } from '@/components/domain/charts/chart-texts';
import { SegmentedControl } from '@/components/ui/segmented-control';

import { type PeriodTrendData, trendReadout } from '../model/history-trend';
import { CHART_TYPE_LABEL } from '../model/history-text';
import { ChartSection, ChartTableBox } from './ChartSection';

/** Narrow chart height: the sticky card stays short so the cards stay reachable (plan §5 FC5). */
const TREND_HEIGHT = 160;
/** Two legend rows of 16 px plus the 4 px gap between them. */
const NARROW_LEGEND_CAP = 'max-[928px]:[&_ul]:max-h-9 max-[928px]:[&_ul]:overflow-y-auto';

/**
 * The sticky Period trend: each period's total against the Budget limit, oldest to newest, as a line or
 * bars. Choosing a point highlights and scrolls to that period's card (stories 101, 104, 108).
 */
export function BudgetPeriodTrend({ data }: { data: PeriodTrendData }) {
  const { setStickyBox, onChoose, onActive } = data;
  const { trend } = data;
  const Chart = data.chart === 'bar' ? BarChart : LineChart;
  const activeIndex = data.activeKey === null ? null : trend.keys.indexOf(data.activeKey);
  return (
    <>
      <div ref={setStickyBox} className="sticky top-0 z-10 bg-background pb-1">
        <ChartSection
          title={trend.title}
          controls={
            <SegmentedControl
              label={CHART_TYPE_LABEL}
              options={CHART_TYPE_OPTIONS}
              value={data.chart}
              onChange={data.onChart}
            />
          }
        >
          <ChartReadout readout={trendReadout(trend, activeIndex === -1 ? null : activeIndex)} />
          {/* Only the chart's points choose (scroll); the Chart type control must not. Below 928 px the
              legend is capped at two rows (it scrolls past that) so the sticky card stays short (§5 FC5). */}
          <div
            className={NARROW_LEGEND_CAP}
            onClick={onChoose}
            onFocus={onChoose}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') onChoose();
            }}
          >
            <Chart
              axis={trend.axis}
              series={trend.series}
              reference={trend.reference}
              activeIndex={activeIndex === -1 ? null : activeIndex}
              onActive={onActive}
              name={trend.title}
              height={TREND_HEIGHT}
              legend={trend.legend}
            />
          </div>
        </ChartSection>
      </div>
      <ChartTableBox>
        <ChartTable caption={trend.title} columns={trend.table.columns} rows={trend.table.rows} />
      </ChartTableBox>
    </>
  );
}
