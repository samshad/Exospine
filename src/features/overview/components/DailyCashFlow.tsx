import { BarChart, ChartTable, INCOME_COLOUR, SPENDING_COLOUR } from '@/components/domain/charts';
import { INCOME_TEXT } from '@/domain';
import { SPENDING_TEXT } from '@/shared/lib/common-texts';

import { DAILY_CHART_HEIGHT, type DailyChart, type DailyCharts } from '../model/daily-cash-flow';

function CurrencyChart({
  chart,
  active,
  onActive,
}: {
  chart: DailyChart;
  active: number | null;
  onActive: (index: number | null) => void;
}) {
  return (
    <li className="flex flex-col gap-2 rounded-xl border bg-card p-3">
      <BarChart
        axis={{ labels: chart.labels, ticks: chart.ticks, names: chart.names, labelStep: 5 }}
        series={[
          { key: 'income', label: INCOME_TEXT, colour: INCOME_COLOUR, points: chart.income },
          {
            key: 'spending',
            label: SPENDING_TEXT,
            colour: SPENDING_COLOUR,
            points: chart.spending,
          },
        ]}
        activeIndex={active}
        onActive={onActive}
        name={chart.title}
        height={DAILY_CHART_HEIGHT}
      />
      <div className="sr-only">
        <ChartTable caption={chart.title} columns={chart.table.columns} rows={chart.table.rows} />
      </div>
    </li>
  );
}

/** The Daily view: one bar chart per currency, Income and Spending for each day of the month. */
export function DailyCashFlow({ daily }: { daily: DailyCharts }) {
  if (daily.charts === undefined) return <div className="h-[120px]" aria-hidden="true" />;
  return (
    <ul className="flex flex-col gap-3">
      {daily.charts.map((chart) => (
        <CurrencyChart
          key={chart.currency}
          chart={chart}
          active={daily.activeOf(chart.currency)}
          onActive={(index) => {
            daily.setActive(chart.currency, index);
          }}
        />
      ))}
    </ul>
  );
}
