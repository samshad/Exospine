import { LoadError } from '@/components/domain';
import { isRepeatingBudget } from '@/domain';
import { Navigate, useParams } from 'react-router';

import { BudgetGone } from './components/BudgetGone';
import { BudgetHistoryView } from './components/BudgetHistoryView';
import { type BudgetLookup, useBudgetLookup } from './hooks/use-budget-detail';
import { useBudgetHistory } from './hooks/use-budget-history';
import { DETAIL_LOAD_FAILED_TEXT } from './model/budget-detail-text';
import { budgetPath } from './model/budget-text';

type Found = Extract<BudgetLookup, { status: 'found' }>;

function HistoryLoaded({ budget }: { budget: Found['budget'] }) {
  return <BudgetHistoryView budget={budget} data={useBudgetHistory(budget)} />;
}

/** `/plan/budgets/:budgetId/history`. Behind a dialog the address prop stands in for the dialog's own. */
export function BudgetHistoryPage({ budgetId }: { budgetId?: string }) {
  const params = useParams();
  const lookup = useBudgetLookup(budgetId ?? params.budgetId ?? '');
  switch (lookup.status) {
    case 'loading':
      return null;
    case 'error':
      return <LoadError message={DETAIL_LOAD_FAILED_TEXT} onRetry={lookup.retry} />;
    case 'not-found':
      return <BudgetGone />;
    case 'found':
      // A one-time or ongoing Budget has no History: send it to its detail (§10 item 2).
      return isRepeatingBudget(lookup.budget) ? (
        <HistoryLoaded budget={lookup.budget} />
      ) : (
        <Navigate to={budgetPath(lookup.budget.id)} replace />
      );
  }
}
