import type { BookScope } from '@/domain';

import { GoalsLoansCardView } from './components/GoalsLoansCardView';
import { useGoalsLoansCard } from './hooks/use-goals-loans-card';

/** The Overview Goals & Loans card (stories 48 to 61, 63, 65, 66). */
export function GoalsLoansCard({
  scope,
  hideWhenEmpty,
}: {
  scope: BookScope;
  hideWhenEmpty: boolean;
}) {
  return <GoalsLoansCardView page={useGoalsLoansCard(scope)} hideWhenEmpty={hideWhenEmpty} />;
}
