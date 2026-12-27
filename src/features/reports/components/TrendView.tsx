import { chartText, SelectField, TooLargeNotice, useFormatting } from '@/components/domain';
import {
  BarChart,
  ChartReadout,
  ChartTable,
  INCOME_COLOUR,
  SPENDING_COLOUR,
} from '@/components/domain/charts';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SelectItem } from '@/components/ui/select';
import { ALL_BOOKS_SCOPE, type CompareLineName } from '@/domain';
import { useState } from 'react';

import type { ReportViewsData } from '../model/report-view-options';
import { SHOW_BY_TEXT, TREND_MODE_TEXT } from '../model/report-view-texts';
import { type TrendChart, trendChart } from '../model/trend-view';

const CHART_HEIGHT = 200;

/** Income, Net and Tax collected are the primary colour; Expense and Tax paid the muted one (D42). */
const COLOUR_OF: Record<CompareLineName, string> = {
  income: INCOME_COLOUR,
  expense: SPENDING_COLOUR,
  net: INCOME_COLOUR,
  'tax-collected': INCOME_COLOUR,
  'tax-paid': SPENDING_COLOUR,
  'net-tax': INCOME_COLOUR,
};

/** Trend's own controls: the mode segments, then Show by; stacked below 640 px, side by side from it (D47). */
export function TrendControls({ views }: { views: ReportViewsData }) {
  const { trend } = views;
  if (trend === null) return null;
  return (
    <div className="flex min-w-0 flex-col gap-3 min-[640px]:flex-row min-[640px]:items-end min-[640px]:gap-4">
      <SegmentedControl
        label={TREND_MODE_TEXT}
        options={trend.modes}
        value={trend.mode}
        onChange={(trendMode) => {
          views.onView({ ...views.settings, trendMode });
        }}
      />
      <div className="min-w-0 min-[640px]:w-48">
        <SelectField
          label={SHOW_BY_TEXT}
          placeholder={SHOW_BY_TEXT}
          value={trend.showBy}
          onValueChange={(value) => {
            const next = trend.showByOptions.find((option) => option.value === value);
            if (next) views.onView({ ...views.settings, showBy: next.value });
          }}
        >
          {trend.showByOptions.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectField>
      </div>
    </div>
  );
}

function TrendChartCard({ chart }: { chart: TrendChart }) {
  const [active, setActive] = useState<number | null>(null);
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-3">
      <ChartReadout readout={chart.readout(active)} />
      <BarChart
        axis={chart.axis}
        series={chart.series.map((series) => ({
          ...series,
          colour: COLOUR_OF[series.key],
        }))}
        activeIndex={active}
        onActive={setActive}
        name={chart.title}
        height={CHART_HEIGHT}
        legend={chart.series.length > 1}
      />
      <div className="sr-only">
        <ChartTable caption={chart.title} columns={chart.table.columns} rows={chart.table.rows} />
      </div>
    </div>
  );
}

/** Trend (rule 15): per currency, a bar chart of the mode, its readout and its screen-reader table. */
export function TrendView({ views }: { views: ReportViewsData }) {
  const { trend } = views;
  const { settings, findCurrency } = useFormatting();
  if (trend === null) return null;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {views.rowNotice && <TooLargeNotice scope={ALL_BOOKS_SCOPE} />}
      {trend.blocks.map((block) => {
        const info = findCurrency(block.currency);
        const chart = trendChart(block, trend.mode, trend.size, chartText(info, settings));
        return (
          <section
            key={block.currency}
            aria-label={block.currency}
            className="flex min-w-0 flex-col gap-2"
          >
            {trend.blocks.length > 1 && <h3 className="text-sm font-medium">{block.currency}</h3>}
            <TrendChartCard key={`${trend.mode}-${trend.size}`} chart={chart} />
          </section>
        );
      })}
    </div>
  );
}
