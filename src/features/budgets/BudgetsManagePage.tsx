import { ManageBudgetsView } from './components/ManageBudgetsView';
import { useBudgetRowActions } from './hooks/use-budget-row-actions';
import { useBudgetsManage } from './hooks/use-budgets-manage';

/** Route container for `/plan/budgets`. */
export function BudgetsManagePage() {
  return <ManageBudgetsView page={useBudgetsManage()} actions={useBudgetRowActions()} />;
}
