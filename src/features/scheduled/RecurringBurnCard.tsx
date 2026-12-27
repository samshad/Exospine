import type { BookScope } from '@/domain';

import { RecurringBurnView } from './components/RecurringBurnView';
import { useSubscriptionGroups } from './hooks/use-subscriptions-page';
import { recurringBurn } from './model/recurring-burn';

/**
 * The Overview Repeating costs card of the Book scope: the Container hook's result goes to the View.
 * `hideWhenEmpty` changes nothing here: the card has no empty text and is absent while loading or
 * with no cost (D3), and a failed read shows its error in every mode (rule 8 over rule 7).
 */
export function RecurringBurnCard({ scope }: { scope: BookScope; hideWhenEmpty: boolean }) {
  const { status, retry, groups } = useSubscriptionGroups(scope);
  return <RecurringBurnView state={{ status, retry, lines: recurringBurn(groups) }} />;
}
