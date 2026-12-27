import type { BookScope } from '@/domain';
import { useMemo } from 'react';

import { planBudgets, type PlanBudgetsPage } from '../model/plan-budgets';
import { useBudgetReads } from './use-budget-reads';
import { useBudgetTotalsMap } from './use-budget-lists';

/** Container for the Plan Budgets section: Budgets, Books, one totals call, today, the display. */
export function usePlanBudgets(scope: BookScope): PlanBudgetsPage {
  const { budgets, books, today, display, precision, inScope } = useBudgetReads(scope);
  const { totals, state } = useBudgetTotalsMap(inScope, today, [budgets, books]);
  const ready = state.status === 'ready';
  const model = useMemo(
    () =>
      ready
        ? planBudgets({
            budgets: inScope,
            books: books.data ?? [],
            today,
            totals,
            display,
            precision,
          })
        : null,
    [ready, inScope, books.data, today, totals, display, precision],
  );
  return { ...state, model };
}
