import type { BookScope } from '@/domain';

import { PlanBudgetsView } from './components/PlanBudgetsView';
import { usePlanBudgets } from './hooks/use-plan-budgets';

/** The Budgets section of the Plan page, following the Book scope the page passes. */
export function PlanBudgetsSection({ scope }: { scope: BookScope }) {
  return <PlanBudgetsView page={usePlanBudgets(scope)} />;
}
