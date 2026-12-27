import type { BookScope } from '@/domain';

import { BudgetsCardView } from './components/BudgetsCardView';
import { useBudgetsCard } from './hooks/use-budgets-card';

/** The Overview Budgets card (stories 37 to 47, 61, 63, 65, 66). */
export function BudgetsCard({
  scope,
  hideWhenEmpty,
}: {
  scope: BookScope;
  hideWhenEmpty: boolean;
}) {
  return <BudgetsCardView page={useBudgetsCard(scope)} hideWhenEmpty={hideWhenEmpty} />;
}
