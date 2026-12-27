import type { BookScope } from '@/domain';

import { SubscriptionsView } from './components/SubscriptionsView';
import { useSubscriptionsPage } from './hooks/use-subscriptions-page';

/** Route-level page: the Container hook's result goes to the View. The Book scope comes from the app. */
export function SubscriptionsPage({ scope }: { scope: BookScope }) {
  return <SubscriptionsView page={useSubscriptionsPage(scope)} />;
}
