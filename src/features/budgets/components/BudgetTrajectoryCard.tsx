import { LoadError, TooLargeNotice } from '@/components/domain';
import { ChartReadout, ChartTable, LineChart } from '@/components/domain/charts';
import { ALL_BOOKS_SCOPE, type Budget } from '@/domain';

import { DETAIL_LOAD_FAILED_TEXT } from '../model/budget-detail-text';
import {
  TRAJECTORY_CHART_HEIGHT,
  TRAJECTORY_TITLE,
  type TrajectoryData,
  trajectoryBlockHeight,
  trajectoryReadout,
} from '../model/trajectory-text';
import { ChartSection } from './ChartSection';
import { TrajectoryToggles } from './TrajectoryToggles';

export function BudgetTrajectoryCard({
  side,
  data,
}: {
  side: Budget['side'];
  data: TrajectoryData;
}) {
  const { card } = data;
  if (data.status === 'error') {
    return (
      <ChartSection title={TRAJECTORY_TITLE[side]}>
        <LoadError message={DETAIL_LOAD_FAILED_TEXT} onRetry={data.retry} />
      </ChartSection>
    );
  }
  // Loading: blank space about the card's height, so what is under it does not jump.
  if (card === null) return <div className="h-[300px]" aria-hidden="true" />;
  if (card.tooLarge) {
    return (
      <ChartSection title={card.title}>
        <TooLargeNotice scope={ALL_BOOKS_SCOPE} />
      </ChartSection>
    );
  }
  return (
    <ChartSection
      title={card.title}
      controls={<TrajectoryToggles card={card} data={data} />}
      table={
        <ChartTable caption={card.title} columns={card.table.columns} rows={card.table.rows} />
      }
    >
      <ChartReadout readout={trajectoryReadout(card, data.activeIndex)} />
      <div style={{ minHeight: trajectoryBlockHeight(card.repeating) }}>
        <LineChart
          axis={{ labels: card.axisLabels, ticks: card.ticks, names: card.axisNames }}
          series={card.lines}
          reference={card.reference}
          activeIndex={data.activeIndex}
          onActive={data.onActive}
          name={card.title}
          height={TRAJECTORY_CHART_HEIGHT}
        />
      </div>
    </ChartSection>
  );
}
