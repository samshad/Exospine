import type { BookScope } from '@/domain';
import { useMemo } from 'react';

import { type BudgetsCardPage, cardGroups, pickBudgets } from '../model/budgets-card';
import { useBudgetTotalsMap } from './use-budget-lists';
import { useBudgetReads } from './use-budget-reads';

/** Container for the Overview Budgets card: the pinned live Budgets in scope and the totals of the rows shown. */
export function useBudgetsCard(scope: BookScope): BudgetsCardPage {
  const { budgets, books, today, display, precision, inScope } = useBudgetReads(scope);
  const pick = useMemo(
    () => pickBudgets(inScope, books.data ?? [], today),
    [inScope, books.data, today],
  );
  const { totals, state } = useBudgetTotalsMap(pick.shown, today, [budgets, books]);
  const groups = useMemo(
    () =>
      state.status === 'ready'
        ? cardGroups(pick.shown, books.data ?? [], { totals, display, precision })
        : [],
    [state.status, pick.shown, books.data, totals, display, precision],
  );
  return { ...state, groups, more: pick.more, empty: pick.empty };
}
