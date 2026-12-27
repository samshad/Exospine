import { LoadError } from '@/components/domain';
import { useLocation, useParams } from 'react-router';

import { BudgetCharts } from './BudgetCharts';
import { BudgetDetailView } from './components/BudgetDetailView';
import { BudgetGone } from './components/BudgetGone';
import { useBudgetDetail, useBudgetLookup } from './hooks/use-budget-detail';
import { DETAIL_LOAD_FAILED_TEXT } from './model/budget-detail-text';
import type { Budget } from '@/domain';

function BudgetDetailLoaded({ budget, search }: { budget: Budget; search: string }) {
  const data = useBudgetDetail(budget, search);
  return (
    <BudgetDetailView
      budget={budget}
      data={data}
      charts={<BudgetCharts budget={budget} period={data.period} filter={data.filter} />}
    />
  );
}

/** `/plan/budgets/:budgetId`. Behind a dialog the address props stand in for the dialog's own. */
export function BudgetDetailPage({ budgetId, search }: { budgetId?: string; search?: string }) {
  const params = useParams();
  const location = useLocation();
  const lookup = useBudgetLookup(budgetId ?? params.budgetId ?? '');
  if (lookup.status === 'loading') return null;
  if (lookup.status === 'error') {
    return <LoadError message={DETAIL_LOAD_FAILED_TEXT} onRetry={lookup.retry} />;
  }
  if (lookup.status === 'not-found') return <BudgetGone />;
  return <BudgetDetailLoaded budget={lookup.budget} search={search ?? location.search} />;
}
