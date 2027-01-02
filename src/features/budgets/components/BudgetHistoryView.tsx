import { DetailHeader, LoadError } from '@/components/domain';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { Budget } from '@/domain';
import type { LoadState } from '@/shared/lib/load-status';
import { modalState } from '@/shared/lib/modal-route';
import { Link, useLocation } from 'react-router';

import {
  ARCHIVED_BADGE_TEXT,
  DETAIL_KICKER,
  DETAIL_LOAD_FAILED_TEXT,
} from '../model/budget-detail-text';
import { budgetEditPath } from '../model/budget-text';
import type { PeriodTrendData } from '../model/history-trend';
import type { HistoryCard } from '../model/history-cards';
import { HISTORY_TITLE, LOAD_MORE_PERIODS_TEXT, NO_PAST_PERIODS_TEXT } from '../model/history-text';
import type { WatchData } from '../model/watch-categories';
import { watchButtonText } from '../model/watch-categories';
import { BudgetPeriodTrend } from './BudgetPeriodTrend';
import { HistoryPeriodCard } from './HistoryPeriodCard';
import { WatchCategoriesDialog } from './WatchCategoriesDialog';
import { WatchedCategoriesCard } from './WatchedCategoriesCard';

export interface BudgetHistoryData extends LoadState {
  readonly cards: readonly HistoryCard[];
  readonly trend: PeriodTrendData;
  readonly watch: WatchData;
  readonly onlyCurrent: boolean;
  readonly hasMore: boolean;
  readonly onMore: () => void;
}

/** A repeating Budget's History: the header, then one card per period, newest first (stories 102, 103). */
export function BudgetHistoryView({ budget, data }: { budget: Budget; data: BudgetHistoryData }) {
  const location = useLocation();
  return (
    <div className="flex flex-col gap-4">
      <DetailHeader
        kicker={DETAIL_KICKER[budget.side]}
        titleClassName="flex flex-wrap items-center gap-2 text-2xl font-semibold"
        title={
          <>
            {HISTORY_TITLE}
            {budget.isArchived && <Badge variant="secondary">{ARCHIVED_BADGE_TEXT}</Badge>}
          </>
        }
        actions={
          <>
            <Button asChild variant="outline">
              <Link to={budgetEditPath(budget.id)} state={modalState(location)}>
                Edit
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                data.watch.setOpen(true);
              }}
            >
              {watchButtonText(data.watch.count)}
            </Button>
          </>
        }
      />
      {data.status === 'error' && (
        <LoadError message={DETAIL_LOAD_FAILED_TEXT} onRetry={data.retry} />
      )}
      {data.cards.length > 0 && <BudgetPeriodTrend data={data.trend} />}
      {data.watch.lines.length > 0 && (
        <WatchedCategoriesCard
          rows={data.watch.cardRows}
          onOpen={() => {
            data.watch.setOpen(true);
          }}
        />
      )}
      <ul className="grid grid-cols-1 gap-3 min-[928px]:grid-cols-2">
        {data.cards.map((card) => (
          <HistoryPeriodCard
            key={card.key}
            budget={budget}
            card={card}
            active={data.trend.activeKey === card.key}
            scrollMargin={data.trend.stickyHeight}
          />
        ))}
      </ul>
      {data.onlyCurrent && <p className="text-sm text-muted-foreground">{NO_PAST_PERIODS_TEXT}</p>}
      {data.hasMore && (
        <Button type="button" variant="outline" className="w-full" onClick={data.onMore}>
          {LOAD_MORE_PERIODS_TEXT}
        </Button>
      )}
      <WatchCategoriesDialog
        open={data.watch.open}
        onOpenChange={data.watch.setOpen}
        options={data.watch.options}
        searchList={data.watch.searchList}
        watched={data.watch.watched}
        onSave={data.watch.save}
      />
    </div>
  );
}
