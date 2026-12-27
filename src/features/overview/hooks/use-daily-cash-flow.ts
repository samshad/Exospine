import { totalAmountText, useFormatting } from '@/components/domain';
import { useDayTotals, useMainCurrency } from '@/db';
import { type BookScope, type DateRange, formatShortMoney } from '@/domain';
import { useMemo, useState } from 'react';

import { dailyCashFlow, type DailyCharts } from '../model/daily-cash-flow';

export interface DailyCashFlowData extends DailyCharts {
  /** The day read; the Overview folds it into its load state while Daily shows. */
  readonly query: ReturnType<typeof useDayTotals>;
}

/** Container for the Daily view: the month's day totals (read only while `enabled`) and each chart's highlighted day. */
export function useDailyCashFlow(
  scope: BookScope,
  month: DateRange,
  enabled: boolean,
): DailyCashFlowData {
  const { from, to } = month;
  const query = useDayTotals(month, scope, enabled);
  const main = useMainCurrency();
  const { settings, findCurrency } = useFormatting();
  // The highlight belongs to one month, so a new month starts clean.
  const [active, setShown] = useState<{ month: string; byCurrency: Record<string, number | null> }>(
    { month: from, byCurrency: {} },
  );
  const charts = useMemo(
    () =>
      query.data === undefined || main.isPending
        ? undefined
        : dailyCashFlow(query.data, { from, to }, main.data, (currency) => ({
            amount: (value) => totalAmountText(value, findCurrency(currency), { settings }),
            // The axis can fall between two minor units on a tiny or empty month.
            tick: (value) => formatShortMoney(Math.round(value), findCurrency(currency), settings),
          })),
    [query.data, main.isPending, main.data, from, to, findCurrency, settings],
  );
  const current = active.month === from ? active.byCurrency : {};
  return {
    query,
    charts,
    activeOf: (currency) => current[currency] ?? null,
    setActive: (currency, index) => {
      setShown({ month: from, byCurrency: { ...current, [currency]: index } });
    },
  };
}
