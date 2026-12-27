import { LoadError } from '@/components/domain';
import { type BudgetId, parseBudgetId } from '@/domain';
import { useParams } from 'react-router';

import { BudgetGone } from './components/BudgetGone';
import { CategoryLimitsView } from './components/CategoryLimitsView';
import { useCategoryLimits } from './hooks/use-category-limits';
import { DETAIL_LOAD_FAILED_TEXT } from './model/budget-detail-text';

function LimitsOfBudget({ id }: { id: BudgetId }) {
  const data = useCategoryLimits(id);
  if (data.gone) return <BudgetGone />;
  if (data.status === 'error' && data.budget === null) {
    return <LoadError message={DETAIL_LOAD_FAILED_TEXT} onRetry={data.retry} />;
  }
  return <CategoryLimitsView data={data} />;
}

/** `/plan/budgets/:budgetId/limits`. Behind a dialog the address prop stands in for the dialog's own. */
export function CategoryLimitsPage({ budgetId }: { budgetId?: string }) {
  const params = useParams();
  const parsed = parseBudgetId(budgetId ?? params.budgetId ?? '');
  return parsed.ok ? <LimitsOfBudget id={parsed.value} /> : <BudgetGone />;
}
