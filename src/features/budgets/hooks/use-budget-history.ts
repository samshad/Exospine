import { useDeviceToday, useFormatting } from '@/components/domain';
import { useBudgetDayTotals } from '@/db/budgets';
import { type Budget, historyPeriods, periodAt, type PeriodRow, periodRows } from '@/domain';
import { WIDE_LAYOUT_QUERY } from '@/shared/lib/layout-queries';
import { useMediaQuery } from '@/shared/hooks/use-media-query';
import { loadState } from '@/shared/lib/load-status';
import { useMemo, useState } from 'react';

import {
  HISTORY_FIRST_COUNT,
  type HistoryCard,
  historyCards,
  historyStep,
} from '../model/history-cards';
import { usePeriodTrend } from './use-period-trend';
import { useWatchData } from './use-watched-categories';

const NO_ROWS: readonly PeriodRow[] = [];

interface Listed {
  readonly cards: readonly HistoryCard[];
  /** The period rows behind the cards, newest first (the trend reads them too). */
  readonly rows: readonly PeriodRow[];
  /** Only the current period is listed and it is not over yet (the "No past periods yet" text). */
  readonly onlyCurrent: boolean;
}

/** Container for a repeating Budget's History: the periods listed, their totals and Load more (stories 102, 103). */
export function useBudgetHistory(budget: Budget) {
  const today = useDeviceToday();
  const wide = useMediaQuery(WIDE_LAYOUT_QUERY);
  const { settings } = useFormatting();
  const [asked, setAsked] = useState({ id: budget.id, count: HISTORY_FIRST_COUNT });
  const count = asked.id === budget.id ? asked.count : HISTORY_FIRST_COUNT;
  const periods = useMemo(() => historyPeriods(budget, today, count), [budget, today, count]);
  const oldest = periods[periods.length - 1];
  const newest = periods[0];
  const span = {
    from: oldest?.from ?? budget.startDate,
    to: newest?.to ?? budget.startDate,
  };
  const [totals] = useBudgetDayTotals(budget, [{ window: span, slice: null }]);
  const days = totals?.data;
  const listed = useMemo<Listed | null>(() => {
    if (days === undefined) return null;
    const rows = periodRows({ budget, periods, days, today });
    return {
      cards: historyCards(budget, rows, settings.percentPrecision),
      rows,
      onlyCurrent: rows.length === 1 && rows[0]?.finished === false,
    };
  }, [budget, periods, days, today, settings.percentPrecision]);
  // Keep the cards on screen while a longer list loads, so nothing above moves (§10 item 14).
  const [kept, setKept] = useState<Listed | null>(null);
  if (listed !== null && listed !== kept) setKept(listed);
  const shown = listed ?? kept;
  const rows = shown?.rows ?? NO_ROWS;
  const watch = useWatchData(budget, rows);
  const trend = usePeriodTrend(budget, rows, watch.lines);
  const hasMore = oldest !== undefined && periodAt(budget, oldest.index - 1) !== null;
  return {
    ...loadState(totals === undefined ? [] : [totals]),
    cards: shown?.cards ?? [],
    trend,
    watch,
    onlyCurrent: shown?.onlyCurrent ?? false,
    hasMore: shown !== null && hasMore,
    onMore: () => {
      setAsked({ id: budget.id, count: count + historyStep(wide) });
    },
  };
}
