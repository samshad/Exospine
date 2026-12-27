import { LoadError, MoneyAmount, TooLargeNotice } from '@/components/domain';
import { ChartReadout, ChartTable, DonutChart } from '@/components/domain/charts';
import { Button } from '@/components/ui/button';
import { ALL_BOOKS_SCOPE, type Budget } from '@/domain';

import {
  type BreakdownData,
  type BreakdownPick,
  type BreakdownRowModel,
  breakdownReadout,
} from '../model/breakdown-card';
import { DETAIL_LOAD_FAILED_TEXT } from '../model/budget-detail-text';
import { BREAKDOWN_TITLE, clearFilterText } from '../model/breakdown-text';
import { BreakdownRows } from './BreakdownRows';
import { ChartSection } from './ChartSection';

/** The Category breakdown card: a donut of where the counted money went, a row per Category, two toggles and a table (stories 97, 98, 108). */
export function BudgetBreakdownCard({
  budget,
  data,
  selected,
  onSelect,
}: {
  budget: Budget;
  data: BreakdownData;
  selected: BreakdownPick | null;
  onSelect: (row: BreakdownRowModel | null) => void;
}) {
  const { card } = data;
  if (data.status === 'error') {
    return (
      <ChartSection title={BREAKDOWN_TITLE}>
        <LoadError message={DETAIL_LOAD_FAILED_TEXT} onRetry={data.retry} />
      </ChartSection>
    );
  }
  // Loading: blank space about the card's height (title row and donut), so the Entries list
  // under it does not jump when the card arrives (the CashFlowCard precedent, 03:251).
  if (card === null) return <div className="h-[290px]" aria-hidden="true" />;
  if (card.tooLarge) {
    return (
      <ChartSection title={card.title}>
        <TooLargeNotice scope={ALL_BOOKS_SCOPE} />
      </ChartSection>
    );
  }
  const controls = (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" onClick={data.onGrouping}>
        {card.groupingToggle.text}
      </Button>
      {card.emptyToggle !== null && (
        <Button type="button" variant="outline" size="sm" onClick={data.onEmpty}>
          {card.emptyToggle.text}
        </Button>
      )}
      {selected !== null && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            onSelect(null);
          }}
        >
          {clearFilterText(selected.name)}
        </Button>
      )}
    </div>
  );
  return (
    <ChartSection
      title={card.title}
      controls={controls}
      table={
        <ChartTable caption={card.title} columns={card.table.columns} rows={card.table.rows} />
      }
    >
      {card.rows.length > 0 && (
        <>
          <ChartReadout readout={breakdownReadout(card, data.activeKey)} />
          <div className="flex flex-col gap-3 min-[928px]:flex-row min-[928px]:items-start min-[928px]:gap-6">
            {card.slices.some((slice) => slice.value > 0) && (
              <div className="mx-auto w-full max-w-[220px] shrink-0">
                <DonutChart
                  slices={card.slices}
                  activeKey={data.activeKey}
                  onActive={data.onActive}
                  name={card.title}
                  centre={
                    <>
                      <span className="block text-xs text-muted-foreground">
                        {card.centreLabel}
                      </span>
                      <MoneyAmount
                        value={card.total}
                        currency={budget.currency}
                        className="block text-sm font-semibold text-foreground"
                      />
                    </>
                  }
                />
              </div>
            )}
            <BreakdownRows
              rows={card.rows}
              currency={budget.currency}
              activeKey={data.activeKey}
              selectedKey={selected?.rowKey ?? null}
              onSelect={onSelect}
            />
          </div>
        </>
      )}
    </ChartSection>
  );
}
