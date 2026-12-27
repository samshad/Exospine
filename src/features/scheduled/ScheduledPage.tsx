import type { BookScope } from '@/domain';
import type { PageAddress } from '@/shared/lib/modal-route';

import { ScheduledView } from './components/ScheduledView';
import { useScheduledPage } from './hooks/use-scheduled-page';

/** Route-level page: the Container hook's result goes to the View. The Book scope comes from the app. */
export function ScheduledPage({ scope, address }: { scope: BookScope; address?: PageAddress }) {
  return <ScheduledView page={useScheduledPage(scope, address)} />;
}
