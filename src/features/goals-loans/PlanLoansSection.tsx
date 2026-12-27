import type { BookScope } from '@/domain';

import { LoansSection } from './components/LoansSection';
import { useLoansSection } from './hooks/use-loans-section';

/** The Loans section of the Plan page; Loans follow the Book scope. */
export function PlanLoansSection({ scope }: { scope: BookScope }) {
  return <LoansSection page={useLoansSection(scope)} />;
}
