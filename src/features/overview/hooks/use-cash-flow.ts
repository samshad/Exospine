import { useMainCurrency, useMonthTotals } from '@/db';
import type { BookScope, DateRange } from '@/domain';

import { cashFlowRows, cashFlowTitle } from '../model/cash-flow';
import type { CashFlowCardData } from '../model/cash-flow-view';
import { useCashFlowView } from './use-cash-flow-view';
import { type DailyCashFlowData, useDailyCashFlow } from './use-daily-cash-flow';

export interface CashFlowData extends CashFlowCardData {
  readonly daily: DailyCashFlowData;
}

/** The card's title, rows, shown view and Daily charts. The day read runs only while Daily shows. */
export function useCashFlow(scope: BookScope, month: DateRange): CashFlowData {
  const totals = useMonthTotals(month, scope);
  const main = useMainCurrency();
  const { view, setView } = useCashFlowView();
  const daily = useDailyCashFlow(scope, month, view === 'daily');
  return {
    title: cashFlowTitle(month),
    rows:
      totals.data === undefined || main.isPending
        ? undefined
        : cashFlowRows(totals.data, month, main.data),
    view,
    onView: setView,
    daily,
  };
}
