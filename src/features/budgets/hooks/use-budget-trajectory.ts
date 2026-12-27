import { totalAmountText, useDeviceToday, useFormatting } from '@/components/domain';
import { useBudgetDayTotals, useBudgetViewPrefs } from '@/db/budgets';
import {
  type Budget,
  type BudgetPeriod,
  formatShortMoney,
  isOpenEndedPeriod,
  isRepeatingBudget,
  periodAt,
  trajectorySeries,
} from '@/domain';
import { loadState } from '@/shared/lib/load-status';
import { useMemo, useState } from 'react';

import { TREND_LIMIT_LABEL } from '../model/history-text';
import {
  dayLabel,
  priorPeriodsOf,
  TRAJECTORY_TITLE,
  trajectoryLines,
  trajectoryNames,
  trajectoryTable,
  type TrajectoryCardModel,
  type TrajectoryData,
} from '../model/trajectory-text';

/** Container for the trajectory card: the counted day totals of the shown and two prior periods, and the three saved toggles. */
export function useBudgetTrajectory(budget: Budget, period: BudgetPeriod): TrajectoryData {
  const today = useDeviceToday();
  const prefs = useBudgetViewPrefs();
  const { settings, findCurrency } = useFormatting();
  const repeating = isRepeatingBudget(budget);
  // The prior periods are always read, so the Prior periods toggle never reloads the card.
  const priors = useMemo(
    () => (repeating ? priorPeriodsOf(period, (k) => periodAt(budget, k)) : []),
    [budget, period, repeating],
  );
  const from = priors[priors.length - 1]?.from ?? period.from;
  const [days] = useBudgetDayTotals(budget, [{ window: { from, to: period.to }, slice: null }]);
  const key = `${budget.id}:${String(period.index)}`;
  const [active, setActive] = useState<{ key: string; index: number | null }>({
    key,
    index: null,
  });
  const rangeLocked = isOpenEndedPeriod(period);
  const range = rangeLocked ? 'to-today' : prefs.range;
  const showPrior = repeating && prefs.prior === 'on';

  const card = useMemo<TrajectoryCardModel | null>(() => {
    if (days?.data === undefined) return null;
    const all = days.data;
    const series = trajectorySeries({
      budget,
      period,
      today,
      days: all,
      prior: priors.map((p) => ({ period: p, days: all })),
      mode: prefs.mode,
      range,
    });
    const info = findCurrency(budget.currency);
    const amountText = (value: number) => totalAmountText(value, info, { settings });
    const lines = trajectoryLines(period, series, showPrior);
    return {
      title: TRAJECTORY_TITLE[budget.side],
      tooLarge: series.tooLarge,
      axisLabels: series.axis.map(dayLabel),
      axisNames: trajectoryNames(series.axis, series.current, amountText),
      lines,
      reference:
        series.limit === null ? undefined : { label: TREND_LIMIT_LABEL, value: series.limit },
      ticks: (value) => formatShortMoney(value, info, settings),
      table: trajectoryTable(series.axis, lines, amountText),
      repeating,
      mode: prefs.mode,
      range,
      rangeLocked,
      prior: showPrior,
    };
  }, [
    budget,
    period,
    today,
    priors,
    prefs.mode,
    range,
    showPrior,
    repeating,
    rangeLocked,
    days?.data,
    findCurrency,
    settings,
  ]);

  return {
    ...loadState(days === undefined ? [] : [days]),
    card,
    activeIndex: active.key === key ? active.index : null,
    onActive: (index) => {
      setActive({ key, index });
    },
    onMode: (mode) => {
      void prefs.set.mode(mode);
    },
    onRange: (next) => {
      void prefs.set.range(next);
    },
    onPrior: () => {
      void prefs.set.prior(showPrior ? 'off' : 'on');
    },
  };
}
