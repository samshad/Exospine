import { historySession } from '@/shared/lib/history-session';
import { useState } from 'react';

import { type CashFlowView, DEFAULT_CASH_FLOW_VIEW, isCashFlowView } from '../model/cash-flow-view';

/** Overview has no history address, so the choice lives under one fixed key for the session. */
const VIEW_KEY = 'view';

const store = historySession<CashFlowView>({
  prefix: 'overview-cash-flow:',
  isValue: isCashFlowView,
  empty: DEFAULT_CASH_FLOW_VIEW,
  isEmpty: (view) => view === DEFAULT_CASH_FLOW_VIEW,
});

/** The cash-flow view: opens on "Income vs spending" and keeps the choice for the session. */
export function useCashFlowView(): { view: CashFlowView; setView: (view: CashFlowView) => void } {
  const [view, setShown] = useState<CashFlowView>(() => store.read(VIEW_KEY));
  return {
    view,
    setView: (next) => {
      setShown(next);
      store.write(VIEW_KEY, next);
    },
  };
}
