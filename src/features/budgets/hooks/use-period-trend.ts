import { totalAmountText, useFormatting } from '@/components/domain';
import { useBudgetViewPrefs } from '@/db/budgets';
import { type Budget, formatShortMoney, type PeriodRow, type TotalAmount } from '@/domain';
import { useElementHeight } from '@/shared/hooks/use-element-width';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { WatchedLine } from '../model/watch-categories';
import { historyCardId, type PeriodTrendData, periodTrend } from '../model/history-trend';

/** Container for the Period trend: the model, the saved chart type, the highlighted point and the card scroll. */
export function usePeriodTrend(
  budget: Budget,
  rows: readonly PeriodRow[],
  watched: readonly WatchedLine[],
): PeriodTrendData {
  const prefs = useBudgetViewPrefs();
  const { settings, findCurrency } = useFormatting();
  const trend = useMemo(() => {
    const info = findCurrency(budget.currency);
    return periodTrend({
      budget,
      rows,
      watched,
      amountText: (amount: TotalAmount) => totalAmountText(amount, info, { settings }),
      shortText: (minor) => formatShortMoney(minor, info, settings),
    });
  }, [budget, rows, watched, settings, findCurrency]);

  const [active, setActive] = useState<{ budget: string; key: string | null; chosen: number }>({
    budget: budget.id,
    key: null,
    chosen: 0,
  });
  const activeKey = active.budget === budget.id ? active.key : null;
  // A point chosen (focus, click, Enter or Space) scrolls its card; hover only highlights.
  const scrolled = useRef(0);
  useEffect(() => {
    if (active.chosen === scrolled.current) return;
    scrolled.current = active.chosen;
    if (activeKey !== null) {
      document.getElementById(historyCardId(activeKey))?.scrollIntoView({ block: 'start' });
    }
  }, [active.chosen, activeKey]);

  const [box, setBox] = useState<HTMLElement | null>(null);
  const stickyHeight = useElementHeight(box) ?? 0;

  return {
    trend,
    chart: prefs.chart,
    onChart: (chart) => {
      void prefs.set.chart(chart);
    },
    activeKey,
    onActive: (index) => {
      const key = index === null ? null : (trend.keys[index] ?? null);
      setActive((current) => ({ ...current, budget: budget.id, key }));
    },
    onChoose: () => {
      setActive((current) => ({ ...current, chosen: current.chosen + 1 }));
    },
    stickyHeight,
    setStickyBox: setBox,
  };
}
