import { matchesSearch, useDeviceToday, useFormatting, useHeldOrder } from '@/components/domain';
import { useBudgets, useBudgetTotalDisplay, useReorderBudgets } from '@/db/budgets';
import type { BudgetId, BudgetTotalDisplay } from '@/domain';
import { useBackClearsSearch } from '@/shared/hooks/use-back-clears-search';
import { movedOrder } from '@/shared/lib/reorder';
import { useMemo, useState } from 'react';

import { type ManageBudgetsPageData, manageBudgets } from '../model/manage-budgets';
import { rowsOf, unarchived } from '../model/plan-budgets';
import { useBudgetTotalsMap } from './use-budget-lists';

/**
 * Container for Manage budgets: the search, the shown order (held until it is saved), the totals
 * of each row and the Remaining or Spent display. A move is written at once.
 */
export function useBudgetsManage(): ManageBudgetsPageData {
  const budgets = useBudgets();
  const reorder = useReorderBudgets();
  const today = useDeviceToday();
  const [display, setDisplay] = useBudgetTotalDisplay();
  const { settings } = useFormatting();
  const [search, setSearch] = useState('');
  useBackClearsSearch(search, () => {
    setSearch('');
  });

  const saved = useMemo(() => budgets.data ?? [], [budgets.data]);
  const { totals, state } = useBudgetTotalsMap(saved, today, [budgets]);

  const counted = unarchived(saved);
  const archived = saved.filter((budget) => budget.isArchived).map((budget) => budget.id);
  const { held, moveTo } = useHeldOrder({
    open: counted,
    write: (next, options) => {
      reorder.mutate({ current: saved, orderedIds: [...next, ...archived] }, options);
    },
  });

  const model =
    state.status === 'ready'
      ? manageBudgets({
          budgets: saved,
          held,
          search,
          matches: (name) => matchesSearch(name, search),
          rows: rowsOf(saved, { totals, display, precision: settings.percentPrecision }),
        })
      : null;

  const onMoveTo = (id: BudgetId, index: number) => {
    const target = model?.active[index]?.id;
    if (target === undefined) return;
    moveTo(movedOrder(counted, held, id, target));
  };

  const onSetDisplay = (next: BudgetTotalDisplay) => {
    void setDisplay(next);
  };

  return {
    ...state,
    model,
    search,
    onSearch: setSearch,
    display,
    onDisplay: onSetDisplay,
    onMoveTo,
  };
}
